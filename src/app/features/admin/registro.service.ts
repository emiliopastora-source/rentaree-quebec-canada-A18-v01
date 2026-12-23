import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { AuditoriaAdmin, Property } from '../../core/models/database.types';

/** Filas por página del registro. */
export const PAGINA_REGISTRO = 50;

/** Anuncio citado en el registro: lo justo para nombrarlo y enlazarlo. */
export type AnuncioRegistro = Pick<Property, 'id' | 'expediente' | 'unit_number' | 'street' | 'city'>;

/**
 * Lectura del registro de acciones de administración (auditoria_admin). Solo lo
 * leen los administradores activos (RLS); nadie lo escribe desde la app.
 */
@Injectable({ providedIn: 'root' })
export class RegistroService {
  private readonly sb = inject(SupabaseService).client;

  /**
   * Las más recientes primero. Pagina por id (identity, crece con cada fila) y
   * no por posición: una acción registrada mientras se lee no desplaza las
   * páginas siguientes ni repite filas. El total solo se cuenta en la primera.
   */
  async pagina(antesDe: number | null): Promise<{ filas: AuditoriaAdmin[]; total: number | null }> {
    let q = this.sb
      .from('auditoria_admin')
      .select('*', antesDe === null ? { count: 'exact' } : {})
      .order('id', { ascending: false })
      .limit(PAGINA_REGISTRO);
    if (antesDe !== null) q = q.lt('id', antesDe);
    const { data, error, count } = await q;
    if (error) throw error;
    return { filas: (data ?? []) as AuditoriaAdmin[], total: count ?? null };
  }

  /** Los anuncios citados en una página (un administrador los lee todos, RLS). */
  async anuncios(ids: string[]): Promise<AnuncioRegistro[]> {
    if (!ids.length) return [];
    const { data, error } = await this.sb
      .from('properties')
      .select('id, expediente, unit_number, street, city')
      .in('id', ids);
    if (error) throw error;
    return (data ?? []) as AnuncioRegistro[];
  }
}
