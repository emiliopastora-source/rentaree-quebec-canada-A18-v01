import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';
import { LanguageService } from '../i18n/language.service';
import { Profile, UserRole } from '../models/database.types';

export interface SignUpData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone: string;
}

/**
 * Ruta a la que volver tras entrar, guardada antes de ir a Google: el regreso
 * de OAuth llega siempre a /mapa (la que está en la lista de Supabase Auth).
 */
const CLAVE_VOLVER = 'rentaree.volver';

/**
 * La ruta de ?volver= si es una ruta interna de la app; si no, null. Descarta
 * URLs absolutas y "//otro.sitio" (redirección abierta) y la propia /auth.
 */
export function rutaVolver(v: string | null | undefined): string | null {
  return v && /^\/(?![/\\])/.test(v) && !/^\/auth(?:[/?#]|$)/.test(v) ? v : null;
}

/** Intervalo mínimo entre comprobaciones del perfil al volver a la pestaña. */
const COMPROBAR_CADA = 60_000;

/**
 * Google devuelve a un usuario baneado a la app con el error en la URL
 * (error_code=user_banned, en la query o en el hash según el flujo).
 */
function vieneDeCuentaBaneada(): boolean {
  if (typeof location === 'undefined') return false;
  const q = new URLSearchParams(location.search);
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  const v = (k: string) => `${q.get(k) ?? ''} ${h.get(k) ?? ''}`;
  return v('error_code').includes('user_banned') || /banned/i.test(v('error_description'));
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);

  // Estado reactivo
  readonly session = signal<Session | null>(null);
  readonly profile = signal<Profile | null>(null);
  readonly loading = signal(true);
  /**
   * True cuando se acaba de rechazar una cuenta desactivada: la pantalla de
   * acceso lo explica en lugar de un error genérico.
   */
  readonly cuentaDesactivada = signal(vieneDeCuentaBaneada());
  private ultimaComprobacion = 0;

  readonly isAuthenticated = computed(() => this.session() !== null);
  readonly role = computed<UserRole | null>(() => this.profile()?.role ?? null);

  /** True si entró con Google y aún no tiene teléfono: pedir completar perfil. */
  readonly needsProfileCompletion = computed(() => {
    const p = this.profile();
    return !!p && (!p.phone || p.phone.trim() === '');
  });

  private readonly ready: Promise<void>;

  /**
   * El cliente ya cargado. Solo se usa donde hay sesión, o detrás de un guard:
   * en los dos casos init() ya lo esperó.
   */
  private get sb(): SupabaseClient {
    return this.supabase.client;
  }

  constructor() {
    this.ready = this.init();
    // Si supabase-js no llega a cargar, la barra superior deja de esperar y
    // muestra «Se connecter»; los guards siguen recibiendo el error.
    this.ready.catch(() => this.loading.set(false));

    // Un usuario desactivado con la app abierta conserva su token hasta una
    // hora (RLS ya le niega los datos). Al volver a la pestaña se revisa su
    // perfil para sacarlo con el mensaje en vez de dejarlo ante pantallas vacías.
    document.addEventListener('visibilitychange', () => {
      const uid = this.session()?.user?.id;
      if (document.visibilityState !== 'visible' || !uid) return;
      if (Date.now() - this.ultimaComprobacion < COMPROBAR_CADA) return;
      void this.loadProfile(uid);
    });
  }

  /** Los guards esperan esta promesa antes de decidir. */
  whenReady(): Promise<void> {
    return this.ready;
  }

  private async init(): Promise<void> {
    // supabase-js se carga en diferido (ver SupabaseService).
    const sb = await this.supabase.listo();

    // Mantiene el estado sincronizado ante login/logout/refresh y el redirect de OAuth.
    sb.auth.onAuthStateChange((_event, session) => {
      this.session.set(session);
      if (session?.user) {
        void this.loadProfile(session.user.id);
      } else {
        this.profile.set(null);
      }
    });

    const { data } = await sb.auth.getSession();
    this.session.set(data.session);
    if (data.session?.user) {
      await this.loadProfile(data.session.user.id);
    }
    this.loading.set(false);
  }

  async loadProfile(userId: string): Promise<void> {
    this.ultimaComprobacion = Date.now();
    const { data, error } = await this.sb
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    if (!error && data) {
      const profile = data as Profile;
      // RLS deja leer el propio perfil aunque esté inactivo, justo para esto.
      if (profile.active === false) {
        await this.expulsar();
        return;
      }
      this.profile.set(profile);
      // El idioma guardado del usuario manda sobre el del navegador.
      this.language.applyFromProfile(profile.language);
    }
  }

  // --- Autenticación ---
  // /auth no tiene guard: estos métodos esperan al cliente por si aún no cargó.

  async signUpWithEmail(d: SignUpData) {
    const sb = await this.supabase.listo();
    return sb.auth.signUp({
      email: d.email,
      password: d.password,
      options: {
        data: { first_name: d.firstName, last_name: d.lastName, phone: d.phone },
      },
    });
  }

  async signInWithEmail(email: string, password: string) {
    const sb = await this.supabase.listo();
    return sb.auth.signInWithPassword({ email, password });
  }

  /** `volver`: la ruta a la que llevarlo al regresar (ver publicGuard). */
  async signInWithGoogle(volver?: string | null) {
    // Siempre se guarda (por defecto /mapa): así publicGuard reconoce la vuelta
    // de Google, aunque no hubiera página a la que volver.
    sessionStorage.setItem(CLAVE_VOLVER, rutaVolver(volver) ?? '/mapa');
    const sb = await this.supabase.listo();
    return sb.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/mapa`,
        queryParams: { access_type: 'offline', prompt: 'select_account' },
      },
    });
  }

  /** La ruta guardada antes de ir a Google, una sola vez (la consume publicGuard). */
  tomarVolver(): string | null {
    const ruta = sessionStorage.getItem(CLAVE_VOLVER);
    sessionStorage.removeItem(CLAVE_VOLVER);
    return rutaVolver(ruta);
  }

  async signOut(): Promise<void> {
    sessionStorage.removeItem(CLAVE_VOLVER);
    await this.sb.auth.signOut();
    this.profile.set(null);
    this.session.set(null);
  }

  /**
   * Cierra la sesión de una cuenta desactivada. Ámbito local: la sesión del
   * servidor puede estar ya revocada por el ban, y el cierre global fallaría
   * dejando el token guardado en el navegador.
   */
  private async expulsar(): Promise<void> {
    this.cuentaDesactivada.set(true);
    this.profile.set(null);
    this.session.set(null);
    await this.sb.auth.signOut({ scope: 'local' });
    // En la navegación inicial decide el guard; después hay que llevarlo a /auth.
    if (this.router.navigated && !this.router.url.startsWith('/auth')) {
      void this.router.navigateByUrl('/auth');
    }
  }

  /** Completa el teléfono tras el primer login con Google. */
  /** Guarda el teléfono que falta. Lanza el error de Supabase si no se guardó. */
  async completeProfilePhone(phone: string): Promise<void> {
    const userId = this.session()?.user?.id;
    if (!userId) throw new Error('No session');
    const { error } = await this.sb
      .from('profiles')
      .update({ phone })
      .eq('id', userId);
    if (error) throw error;
    await this.loadProfile(userId);
  }
}
