import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { SupabaseService } from '../../core/supabase/supabase.service';
import {
  CaProvince,
  MediaType,
  Property,
  PropertyDimension,
  PropertyMedia,
  PropertyStatus,
  PropertyType,
  UserRole,
} from '../../core/models/database.types';
import { EMPTY_FILTERS, PropertyFilters } from './property-filters';
import { PHOTO_BUCKET_MAX_BYTES } from '../../core/config/constants';
import { reducirFoto } from '../../core/util/imagenes';

type CamposContacto = 'contact_first_name' | 'contact_last_name' | 'contact_phone' | 'contact_email';

/**
 * Una propiedad tal como la lee cualquiera. El contacto solo llega con sesión:
 * ver al propietario es el paso para alquilar, y alquilar exige estar
 * conectado. La base lo impone (migración lectura_publica_anon: anon no tiene
 * SELECT sobre esas cuatro columnas).
 */
export type PropertyPublica = Omit<Property, CamposContacto> & Partial<Pick<Property, CamposContacto>>;

/**
 * Columnas que puede pedir un visitante sin sesión: todas menos el contacto.
 * Es la misma lista que la concesión a anon de esa migración, y cambian juntas;
 * con "*" PostgREST pediría también el contacto y la base negaría la consulta.
 */
const COLUMNAS_PUBLICAS =
  'id, expediente, owner_id, property_type, status, title, description, price, currency, ' +
  'bedrooms, bathrooms, area, area_unit, unit_number, street, city, province, postal_code, ' +
  'country, neighbourhood, latitude, longitude, scanned_by, created_at, updated_at';

export interface PropertyCardMedia {
  storage_path: string | null;
  media_type: MediaType;
  sort_order: number;
  /** URL embebida del recorrido 3D (para extraer la miniatura de Matterport). */
  embed_url: string | null;
}

export interface PropertyCard extends PropertyPublica {
  property_media?: PropertyCardMedia[];
  /**
   * Solo los ids: basta para saber cuántas habitaciones se midieron en el
   * escaneo y poder anunciarlo en la tarjeta. Es el diferenciador del producto,
   * así que tiene que verse ya en el listado, no solo en la ficha.
   */
  property_dimensions?: { id: string }[];
}

/** Orden que entiende buscar_propiedades. */
export type OrdenBusqueda = 'recientes' | 'cerca' | 'precio-asc' | 'precio-desc';

export interface OpcionesBusqueda {
  /** 'recientes' si se omite. 'cerca' sin `cerca` también da 'recientes'. */
  orden?: OrdenBusqueda;
  /** Punto desde el que se mide 'cerca'. */
  cerca?: { lat: number; lng: number } | null;
  /** Cuántas saltar (las ya cargadas). */
  desde?: number;
  /** Cuántas traer; null o sin poner, todas. */
  cantidad?: number | null;
  /** false: sin fotos ni piezas, para los pines del mapa. */
  medios?: boolean;
  /** Una propiedad que no debe salir (la de la ficha, en sus cercanas). */
  excluir?: string;
}

/** Una página de resultados y cuántos hay en total con esos filtros. */
export interface PaginaPropiedades {
  total: number;
  propiedades: PropertyCard[];
}

/** Propiedad completa para la ficha: con medios y dimensiones (y el contacto, con sesión). */
export interface PropertyDetail extends PropertyPublica {
  property_media: PropertyMedia[];
  property_dimensions: PropertyDimension[];
}

/**
 * ¿Puede este usuario editar esta propiedad? Es el espejo en el cliente de la
 * política RLS `properties_update` (owner_id = auth.uid() OR is_admin()): solo
 * sirve para mostrar u ocultar el botón. Quien autoriza de verdad es la base.
 */
export function canEditProperty(
  property: Pick<Property, 'owner_id'> | null,
  userId: string | null,
  role: UserRole | null,
): boolean {
  if (!property || !userId) return false;
  return property.owner_id === userId || role === 'administrador';
}

/** Datos para crear una propiedad (sin expediente: lo pone el trigger). */
/**
 * Prepara una foto para subirla: reducida a FOTO_LADO_MAX y re-codificada como
 * JPEG, lo que además borra el EXIF (GPS incluido). Si el navegador no puede
 * decodificarla, sube el original, siempre que quepa en el bucket.
 */
async function prepararFoto(file: File): Promise<{ cuerpo: Blob; tipo: string; ext: string }> {
  try {
    return { cuerpo: await reducirFoto(file), tipo: 'image/jpeg', ext: 'jpg' };
  } catch (e) {
    if (file.size > PHOTO_BUCKET_MAX_BYTES) throw e;
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    return { cuerpo: file, tipo: file.type, ext };
  }
}

export interface NewPropertyInput {
  property_type: PropertyType;
  status: PropertyStatus;
  title: string | null;
  description: string | null;
  price: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  area: number | null;
  area_unit: string;
  contact_first_name: string;
  contact_last_name: string;
  contact_phone: string;
  contact_email: string;
  unit_number: string | null;
  street: string;
  city: string;
  province: CaProvince;
  postal_code: string;
  neighbourhood: string | null;
  latitude: number | null;
  longitude: number | null;
}

@Injectable({ providedIn: 'root' })
export class PropertyService {
  private readonly sb = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);

  /**
   * Columnas de properties según haya sesión. Las rutas públicas esperan a la
   * sesión (publicGuard), así que al consultar ya se sabe si la hay.
   */
  private columnas(): string {
    return this.auth.isAuthenticated() ? '*' : COLUMNAS_PUBLICAS;
  }

  /**
   * Busca en la base (RPC buscar_propiedades), que filtra, ordena y pagina.
   * RLS ya limita lo visible: sin "solo mías", la función pide los disponibles.
   * Las filas traen solo las columnas públicas, nunca el contacto: son para
   * tarjetas y pines.
   */
  async buscar(filters: PropertyFilters, o: OpcionesBusqueda = {}): Promise<PaginaPropiedades> {
    const { data, error } = await this.sb.rpc('buscar_propiedades', {
      p_texto: filters.text.trim() || null,
      p_tipos: filters.types.length ? filters.types : null,
      p_precio_min: filters.priceMin,
      p_precio_max: filters.priceMax,
      p_solo_mias: filters.onlyMine,
      p_solo_escaneadas: filters.onlyScanned,
      p_orden: o.orden ?? 'recientes',
      p_lat: o.cerca?.lat ?? null,
      p_lng: o.cerca?.lng ?? null,
      p_excluir: o.excluir ?? null,
      p_desde: o.desde ?? 0,
      p_cantidad: o.cantidad ?? null,
      p_medios: o.medios ?? true,
    });
    if (error) throw error;
    const r = data as Partial<PaginaPropiedades> | null;
    return { total: r?.total ?? 0, propiedades: r?.propiedades ?? [] };
  }

  /**
   * Todos los anuncios disponibles, con sus medios: la Carte vivante los pinta
   * todos a la vez. Con sesión trae también el contacto, que enseña su ficha corta.
   */
  async disponibles(): Promise<PropertyCard[]> {
    const { data, error } = await this.sb
      .from('properties')
      .select(`${this.columnas()}, property_media(storage_path, media_type, sort_order, embed_url), property_dimensions(id)`)
      .eq('status', 'disponible')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as unknown as PropertyCard[];
  }

  /**
   * Una tarjeta suelta: en la vista solo mapa, el pin tocado puede no estar
   * entre las tarjetas ya cargadas.
   */
  async tarjeta(id: string): Promise<PropertyCard | null> {
    const { data, error } = await this.sb
      .from('properties')
      .select(`${this.columnas()}, property_media(storage_path, media_type, sort_order, embed_url), property_dimensions(id)`)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return (data as unknown as PropertyCard | null) ?? null;
  }

  /**
   * Propiedades disponibles cercanas a una dada, de la más cercana a la más
   * lejana, sin la propia. Si la propiedad no tiene coordenadas, las más
   * recientes. La base ordena (buscar_propiedades), así que son las más
   * cercanas de verdad, no solo entre las últimas publicadas.
   */
  async nearby(
    property: Pick<Property, 'id' | 'latitude' | 'longitude'>,
    cap = 60,
  ): Promise<PropertyCard[]> {
    const { latitude: lat, longitude: lng } = property;
    const { propiedades } = await this.buscar(EMPTY_FILTERS, {
      orden: 'cerca',
      cerca: lat != null && lng != null ? { lat, lng } : null,
      excluir: property.id,
      cantidad: cap,
    });
    return propiedades;
  }

  /** URL pública de una foto almacenada en el bucket property-photos. */
  photoUrl(path: string | null | undefined): string | null {
    if (!path) return null;
    const { data } = this.sb.storage.from('property-photos').getPublicUrl(path);
    return data.publicUrl;
  }

  /** URL pública de un video en el bucket property-videos. */
  videoUrl(path: string | null | undefined): string | null {
    if (!path) return null;
    const { data } = this.sb.storage.from('property-videos').getPublicUrl(path);
    return data.publicUrl;
  }

  /** Trae una propiedad con sus medios y dimensiones (para la ficha). */
  async getById(id: string): Promise<PropertyDetail | null> {
    const { data, error } = await this.sb
      .from('properties')
      .select(`${this.columnas()}, property_media(*), property_dimensions(*)`)
      .eq('id', id)
      .maybeSingle();
    // Un id que no es un uuid (/propiedad/abc) no existe: no es un fallo de red.
    if (error?.code === '22P02') return null;
    if (error) throw error;
    return (data as unknown as PropertyDetail | null) ?? null;
  }

  /**
   * Crea una propiedad. El expediente (EXP-AAAAMM-DD-NNNN) lo genera el trigger
   * de la base de datos, así que NO se envía desde aquí.
   */
  async create(input: NewPropertyInput, ownerId: string): Promise<Property> {
    const { data, error } = await this.sb
      .from('properties')
      .insert({ ...input, owner_id: ownerId })
      .select()
      .single();
    if (error) throw error;
    return data as Property;
  }

  // --- Fotos (bucket property-photos + filas en property_media) ---

  /** Fotos ya guardadas de una propiedad, en orden de portada. */
  async listPhotos(propertyId: string): Promise<PropertyMedia[]> {
    const { data, error } = await this.sb
      .from('property_media')
      .select('*')
      .eq('property_id', propertyId)
      .eq('media_type', 'photo')
      .order('sort_order', { ascending: true });
    if (error) throw error;
    return (data ?? []) as PropertyMedia[];
  }

  /**
   * Sube las fotos al bucket y crea sus filas en property_media.
   * El orden del array es el orden de la galería: la primera es la portada.
   * `startOrder` permite añadir fotos detrás de las que ya existen.
   * Si una subida falla, se borran los archivos ya subidos para no dejar huérfanos.
   */
  async uploadPhotos(
    propertyId: string,
    files: File[],
    opts: { startOrder?: number; onProgress?: (done: number, total: number) => void } = {},
  ): Promise<void> {
    if (!files.length) return;
    const { startOrder = 0, onProgress } = opts;
    const bucket = this.sb.storage.from('property-photos');
    const paths: string[] = [];

    try {
      for (const [i, file] of files.entries()) {
        const { cuerpo, tipo, ext } = await prepararFoto(file);
        const path = `${propertyId}/${crypto.randomUUID()}.${ext}`;
        const { error } = await bucket.upload(path, cuerpo, {
          contentType: tipo,
          upsert: false,
        });
        if (error) throw error;
        paths.push(path);
        onProgress?.(i + 1, files.length);
      }

      const { error } = await this.sb.from('property_media').insert(
        paths.map((storage_path, i) => ({
          property_id: propertyId,
          media_type: 'photo' as MediaType,
          storage_path,
          sort_order: startOrder + i,
        })),
      );
      if (error) throw error;
    } catch (e) {
      if (paths.length) await bucket.remove(paths);
      throw e;
    }
  }

  /** Borra una foto: primero la fila, luego el archivo del bucket. */
  async deletePhoto(media: PropertyMedia): Promise<void> {
    const { error } = await this.sb.from('property_media').delete().eq('id', media.id);
    if (error) throw error;
    if (media.storage_path) {
      await this.sb.storage.from('property-photos').remove([media.storage_path]);
    }
  }

  /**
   * Actualiza una propiedad. El expediente y el owner_id no se tocan: el primero
   * lo genera la base, el segundo definiría de quién es. RLS decide si se puede.
   */
  /** Al editar se puede omitir la superficie: la de una propiedad medida es del escaneo. */
  async update(id: string, input: Partial<NewPropertyInput>): Promise<Property> {
    const { data, error } = await this.sb
      .from('properties')
      .update(input)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data as Property;
  }

  /**
   * Retira un anuncio ('inactiva') o lo vuelve a publicar ('disponible').
   * "Eliminar" un anuncio es retirarlo: nunca se borra la fila, como a los
   * usuarios se los desactiva. Decide properties_update (dueño o administrador).
   * Devuelve false si no cambió ninguna fila: un UPDATE que RLS niega no da
   * error, solo cero filas.
   */
  async cambiarEstado(id: string, status: PropertyStatus): Promise<boolean> {
    const { data, error } = await this.sb
      .from('properties')
      .update({ status })
      .eq('id', id)
      .select('id');
    if (error) throw error;
    return (data ?? []).length > 0;
  }

  /** Solicita la visita de escaneo 3D para una propiedad. */
  async requestScan(propertyId: string, requestedBy: string, notes?: string | null): Promise<void> {
    const { error } = await this.sb.from('scan_requests').insert({
      property_id: propertyId,
      requested_by: requestedBy,
      status: 'solicitado',
      notes: notes ?? null,
    });
    if (error) throw error;
  }
}
