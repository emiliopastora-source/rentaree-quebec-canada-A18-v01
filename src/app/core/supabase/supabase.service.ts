import { Injectable } from '@angular/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';

/**
 * El cliente de @supabase/supabase-js, como singleton de Angular.
 *
 * La librería (unos 270 kB) se carga en diferido con import(), para que no entre
 * en el paquete inicial y la landing pinte sin esperarla. La descarga empieza al
 * arrancar la app, porque LanguageService crea este servicio en el arranque.
 *
 * - `listo()` resuelve con el cliente. AuthService lo espera antes de leer la
 *   sesión, y los guards esperan a AuthService (`whenReady()`), así que toda
 *   pantalla detrás de un guard encuentra el cliente ya cargado.
 * - `client` es el cliente ya cargado, y lanza un error si aún no lo está. Lo
 *   usan los servicios de esas pantallas. Lo que pueda ejecutarse antes (la
 *   barra superior, /auth, el idioma) espera a `listo()`.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private cliente: SupabaseClient | null = null;

  private readonly carga: Promise<SupabaseClient> = import('@supabase/supabase-js').then(
    ({ createClient }) =>
      (this.cliente = createClient(environment.supabaseUrl, environment.supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true, // procesa el redirect de Google OAuth
          flowType: 'pkce',
        },
      })),
  );

  /** Resuelve con el cliente en cuanto la librería ha cargado. */
  listo(): Promise<SupabaseClient> {
    return this.carga;
  }

  /** El cliente ya cargado. Antes de eso lanza un error: hay que esperar a `listo()`. */
  get client(): SupabaseClient {
    if (!this.cliente) {
      throw new Error('SupabaseService: el cliente aún no ha cargado. Espera a listo() o a AuthService.whenReady().');
    }
    return this.cliente;
  }
}
