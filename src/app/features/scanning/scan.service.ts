import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { urlRecorrido } from '../../core/util/recorridos';
import {
  Profile,
  Property,
  PropertyDimension,
  PropertyMedia,
  ScanRequest,
  ScanStatus,
} from '../../core/models/database.types';

/** Solicitud con la propiedad embebida (para listarlas con contexto). */
export interface ScanRequestFull extends ScanRequest {
  properties: Property;
}

/** Vista de la visita de escaneo para el propietario (ficha de la propiedad). */
export interface ScanVisit {
  id: string;
  status: ScanStatus;
  scheduled_at: string | null;
  /** Nombre del escáner asignado (solo legible por el propietario vía RLS). */
  scanner: { first_name: string; last_name: string } | null;
}

/** Fila de dimensión que el escáner registra tras el escaneo. */
export interface DimensionInput {
  room_name: string;
  width: number | null;
  length: number | null;
  area: number | null;
  unit: string;
}

@Injectable({ providedIn: 'root' })
export class ScanService {
  private readonly sb = inject(SupabaseService).client;

  /**
   * Solicitudes visibles. RLS ya filtra: el escáner ve las suyas,
   * el administrador ve todas.
   */
  async listRequests(): Promise<ScanRequestFull[]> {
    const { data, error } = await this.sb
      .from('scan_requests')
      .select('*, properties(*)')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as ScanRequestFull[];
  }

  async updateStatus(
    id: string,
    status: ScanStatus,
    scheduledAt?: string | null,
  ): Promise<void> {
    const patch: Record<string, unknown> = { status };
    if (scheduledAt !== undefined) patch['scheduled_at'] = scheduledAt;
    const { error } = await this.sb.from('scan_requests').update(patch).eq('id', id);
    if (error) throw error;
  }

  /** Agenda (o reagenda) la visita: fija la fecha/hora del escaneo. */
  async schedule(requestId: string, scheduledAt: string | null): Promise<void> {
    const { error } = await this.sb
      .from('scan_requests')
      .update({ scheduled_at: scheduledAt })
      .eq('id', requestId);
    if (error) throw error;
  }

  /**
   * Visita de escaneo de una propiedad, con el nombre del escáner asignado.
   * RLS: el propietario (requested_by) puede leerla; el nombre del escáner es
   * legible porque profiles_select deja leer el perfil del escáner asignado a
   * quien pidió la visita.
   */
  async getVisitForProperty(propertyId: string): Promise<ScanVisit | null> {
    const { data, error } = await this.sb
      .from('scan_requests')
      .select(
        'id, status, scheduled_at, scanner:profiles!scan_requests_scanner_id_fkey(first_name, last_name)',
      )
      .eq('property_id', propertyId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return (data as ScanVisit | null) ?? null;
  }

  /** Recorridos 3D (tour_3d) de una propiedad, en orden. */
  async listTours(propertyId: string): Promise<PropertyMedia[]> {
    const { data, error } = await this.sb
      .from('property_media')
      .select('*')
      .eq('property_id', propertyId)
      .eq('media_type', 'tour_3d')
      .order('sort_order', { ascending: true });
    if (error) throw error;
    return (data ?? []) as PropertyMedia[];
  }

  /**
   * Guarda TODOS los recorridos 3D de una propiedad: la lista completa, en
   * orden, reemplaza a la guardada; una lista vacía la deja sin recorridos.
   * Es una sola transacción en la base (RPC guardar_recorridos): si algo falla,
   * los recorridos anteriores siguen ahí.
   */
  async saveTours(propertyId: string, urls: string[]): Promise<void> {
    // Una URL no permitida ni se envía. La base también la rechaza (restricción
    // property_media_recorrido_permitido), pero con un mensaje técnico.
    const clean = urls.map((u) => u.trim()).filter(Boolean);
    if (clean.some((u) => !urlRecorrido(u))) throw new Error('URL de recorrido no permitida');

    const { error } = await this.sb.rpc('guardar_recorridos', { p_propiedad: propertyId, p_urls: clean });
    if (error) throw error;
  }

  async listDimensions(propertyId: string): Promise<PropertyDimension[]> {
    const { data, error } = await this.sb
      .from('property_dimensions')
      .select('*')
      .eq('property_id', propertyId);
    if (error) throw error;
    return (data ?? []) as PropertyDimension[];
  }

  /**
   * Reemplaza las piezas medidas de la propiedad: la lista completa sustituye a
   * la guardada, en una sola transacción (RPC guardar_medidas). Una pieza sin
   * nombre no se guarda. La superficie total (properties.area) no se envía: la
   * base la recalcula como la suma de las piezas, en m².
   */
  async saveDimensions(propertyId: string, rows: DimensionInput[]): Promise<void> {
    const { error } = await this.sb.rpc('guardar_medidas', { p_propiedad: propertyId, p_piezas: rows });
    if (error) throw error;
  }

  // --- Solo administrador ---

  async listProfiles(): Promise<Profile[]> {
    const { data, error } = await this.sb
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as Profile[];
  }

  async setRole(userId: string, role: Profile['role']): Promise<void> {
    const { error } = await this.sb.from('profiles').update({ role }).eq('id', userId);
    if (error) throw error;
  }

  /**
   * Asigna el escáner de una visita, o lo quita con null (RPC asignar_escaner).
   * La base mueve juntos, en una transacción, scan_requests.scanner_id y
   * properties.scanned_by: esa columna es la que le da permiso sobre la
   * propiedad. Solo un administrador puede, y solo a un escáner activo.
   */
  async assignScanner(requestId: string, scannerId: string | null): Promise<void> {
    const { error } = await this.sb.rpc('asignar_escaner', { p_solicitud: requestId, p_escaner: scannerId });
    if (error) throw error;
  }
}
