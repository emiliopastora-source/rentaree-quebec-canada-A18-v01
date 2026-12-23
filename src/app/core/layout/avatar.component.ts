import { Component, computed, effect, inject, input, signal, ChangeDetectionStrategy } from '@angular/core';
import { Profile } from '../models/database.types';
import { SupabaseService } from '../supabase/supabase.service';

/** Lo mínimo de un perfil que hace falta para dibujar su avatar. */
export type PerfilAvatar = Pick<Profile, 'first_name' | 'last_name' | 'avatar_path' | 'provider_avatar_url'>;

/**
 * Foto de perfil en un círculo. Orden: la foto propia (bucket avatars), la de la
 * cuenta de Google, y sin ninguna, las iniciales sobre espresso.
 *
 * Es decorativo (aria-hidden): quien lo coloca pone siempre el nombre al lado en
 * texto. Si la imagen no carga (archivo borrado, red), vuelve a las iniciales.
 * La ruta cambia con cada foto nueva (nombre único), así que la caché del
 * navegador nunca muestra la anterior.
 */
@Component({
  selector: 'app-avatar',
  standalone: true,
  host: {
    'aria-hidden': 'true',
    '[style.--av]': 'size() + "px"',
  },
  template: `
    @if (url() && !fallo()) {
      <img [src]="url()" alt="" decoding="async" referrerpolicy="no-referrer" (error)="fallo.set(true)" />
    } @else {
      {{ iniciales() }}
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host {
      display: inline-grid; place-items: center; flex: none;
      width: var(--av); height: var(--av); border-radius: 50%; overflow: hidden;
      background: var(--espresso); color: var(--cream);
      font-weight: 700; font-size: calc(var(--av) * 0.34); line-height: 1; letter-spacing: 0.02em;
      user-select: none; -webkit-user-select: none;
    }
    img { display: block; width: 100%; height: 100%; object-fit: cover; }
  `],
})
export class AvatarComponent {
  // Se lee el cliente solo al construir la URL de una foto propia: para eso
  // hace falta un perfil, y con un perfil el cliente ya cargó.
  private readonly supabase = inject(SupabaseService);

  readonly perfil = input<PerfilAvatar | null | undefined>(null);
  /** Diámetro en px. */
  readonly size = input(36);
  /** Imagen que manda sobre la del perfil: la vista previa de una foto aún sin guardar. */
  readonly src = input<string | null>(null);

  readonly fallo = signal(false);

  readonly url = computed(() => {
    const previa = this.src();
    if (previa) return previa;
    const p = this.perfil();
    if (p?.avatar_path) return this.supabase.client.storage.from('avatars').getPublicUrl(p.avatar_path).data.publicUrl;
    if (p?.provider_avatar_url) return fotoGoogle(p.provider_avatar_url, this.size());
    return null;
  });

  readonly iniciales = computed(() => {
    const p = this.perfil();
    const ini = `${p?.first_name?.trim()[0] ?? ''}${p?.last_name?.trim()[0] ?? ''}`.toUpperCase();
    return ini || '·';
  });

  constructor() {
    // Una foto nueva merece un intento nuevo aunque la anterior fallara.
    effect(() => {
      this.url();
      this.fallo.set(false);
    });
  }
}

/**
 * Google sirve la foto al tamaño pedido en el sufijo (=s96-c: 96 px, recortada).
 * Se pide al doble del diámetro para pantallas retina, con un máximo de 512.
 */
function fotoGoogle(url: string, diametro: number): string {
  const px = Math.min(512, Math.ceil(diametro * 2));
  return /=s\d+(-c)?$/.test(url) ? url.replace(/=s\d+(-c)?$/, `=s${px}-c`) : url;
}
