import { Injectable, inject } from '@angular/core';
import { Profile } from '../models/database.types';
import { SupabaseService } from '../supabase/supabase.service';
import { aJpeg } from './imagenes';

/**
 * La foto de perfil en Storage: avatars/<id del perfil>/<uuid>.jpg, y su ruta en
 * profiles.avatar_path. La usan el propio usuario (/perfil) y el administrador
 * (la ficha de usuario en /admin); quién puede tocar qué lo deciden las políticas
 * avatars_* y profiles_update, no este servicio.
 *
 * Cada foto nueva lleva un nombre nuevo: la caché del navegador nunca enseña la
 * anterior, y el archivo puede guardarse en caché un año.
 */
@Injectable({ providedIn: 'root' })
export class FotosPerfilService {
  private readonly sb = inject(SupabaseService).client;

  /**
   * Sube la foto, la fija en el perfil y borra la anterior. Si el perfil no se
   * actualiza, se borra la recién subida: ni huérfanos ni un perfil apuntando a
   * un archivo que no existe. Devuelve la fila actualizada.
   */
  async cambiar(id: string, jpeg: Blob): Promise<Profile> {
    const anterior = await this.rutaActual(id);
    const ruta = `${id}/${crypto.randomUUID()}.jpg`;
    const bucket = this.sb.storage.from('avatars');

    const { error } = await bucket.upload(ruta, jpeg, {
      contentType: 'image/jpeg',
      upsert: false,
      cacheControl: '31536000',
    });
    if (error) throw error;

    let perfil: Profile;
    try {
      perfil = await this.fijar(id, ruta);
    } catch (e) {
      await bucket.remove([ruta]);
      throw e;
    }
    // Silencioso: si falla, queda un archivo suelto en su carpeta, no un error visible.
    if (anterior) await bucket.remove([anterior]);
    return perfil;
  }

  /** Quita la foto propia (vuelve la de Google o las iniciales): primero el perfil, después el archivo. */
  async quitar(id: string): Promise<Profile> {
    const anterior = await this.rutaActual(id);
    const perfil = await this.fijar(id, null);
    if (anterior) await this.sb.storage.from('avatars').remove([anterior]);
    return perfil;
  }

  /** Se lee de la base, no de una copia en memoria: otra sesión pudo cambiarla. */
  private async rutaActual(id: string): Promise<string | null> {
    const { data, error } = await this.sb.from('profiles').select('avatar_path').eq('id', id).single();
    if (error) throw error;
    return (data as Pick<Profile, 'avatar_path'>).avatar_path;
  }

  private async fijar(id: string, ruta: string | null): Promise<Profile> {
    const { data, error } = await this.sb
      .from('profiles')
      .update({ avatar_path: ruta })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data as Profile;
  }
}

/**
 * Recorta la imagen a un cuadrado centrado y la reduce a `lado` px como JPEG.
 * Respeta la orientación EXIF de las fotos de móvil. El fondo de las imágenes
 * con transparencia es el crema de la carta (un JPEG no tiene alfa).
 */
export async function recortarAvatar(archivo: File, lado: number): Promise<Blob> {
  const bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  try {
    const s = Math.min(bmp.width, bmp.height);
    const out = Math.min(lado, s);
    const recorte = { x: (bmp.width - s) / 2, y: (bmp.height - s) / 2, ancho: s, alto: s };
    return await aJpeg(bmp, recorte, out, out, 0.86);
  } finally {
    bmp.close();
  }
}
