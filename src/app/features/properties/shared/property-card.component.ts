import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { AuthService } from '../../../core/auth/auth.service';
import { PropertyCard, PropertyService, canEditProperty } from '../property.service';
import { propertyTypeKey } from '../../../core/config/constants';
import { buildAddress, formatCAD, formatNumber } from '../../../core/util/format';
import { matterportThumb } from './property-media';

/**
 * Tarjeta de propiedad ("pcard" de la referencia): foto, ubicación en versalitas,
 * título y precio en serif, y una fila de datos bajo un filete.
 * 'grid' = vertical (móvil, cuadrícula); 'list' = horizontal compacta (junto al mapa).
 */
@Component({
  selector: 'app-property-card',
  standalone: true,
  imports: [RouterLink, TranslocoDirective],
  template: `
    <article class="pc" [class.pc--sel]="selected()" [class.pc--grid]="layout() === 'grid'"
      [class.pc--stretch]="stretch()" *transloco="let t">
      <div class="ph">
        @if (thumb()) {
          <img [src]="thumb()" loading="lazy" decoding="async"
            [alt]="t('property.card.photoAlt', { type: t(typeKey()), address: address() })" />
        } @else {
          <svg viewBox="0 0 120 90" fill="none" aria-hidden="true" class="ph__plan">
            <rect x="12" y="12" width="96" height="66" stroke="currentColor" stroke-width="1.5"/>
            <line x1="66" y1="12" x2="66" y2="48" stroke="currentColor" stroke-width="1.5"/>
            <line x1="66" y1="48" x2="108" y2="48" stroke="currentColor" stroke-width="1.5"/>
          </svg>
        }

        <div class="ph__tags">
          <!-- El diferenciador, visible ya en el listado: sin esto Rentaree se
               ve igual que cualquier portal inmobiliario. -->
          @if (hasTour()) {
            <span class="trust">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5"/><path d="M12 12v10"/>
              </svg>
              {{ t('property.card.badge3d') }}
            </span>
          }
          @if (property().status !== 'disponible') {
            <span class="chip chip--warn">{{ t('property.status.' + property().status) }}</span>
          }
        </div>
      </div>

      <div class="bd">
        <span class="loc">{{ loc() }}</span>
        <h3 class="ttl">{{ property().title || t(typeKey()) }}</h3>
        <p class="price tnum">{{ price() }} <small>{{ t('property.perMonth') }}</small></p>
        <p class="addr">{{ address() }}</p>

        <div class="specs">
          @if (property().bedrooms != null) {
            <span>
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6"/><path d="M3 15h18"/>
                <path d="M6 10V7a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/><path d="M3 18v2"/><path d="M21 18v2"/>
              </svg>
              {{ property().bedrooms }} {{ t('property.card.bedroomsShort') }}
            </span>
          }
          @if (property().bathrooms != null) {
            <span>
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 12h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M6 12V6a2 2 0 0 1 4 0"/>
                <path d="M7 19l-1 2"/><path d="M17 19l1 2"/>
              </svg>
              {{ property().bathrooms }} {{ t('property.card.bathroomsShort') }}
            </span>
          }
          @if (area(); as a) {
            <span class="tnum">
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 9V4h5"/><path d="M15 4h5v5"/><path d="M20 15v5h-5"/><path d="M9 20H4v-5"/>
              </svg>
              {{ a }}
            </span>
          }
        </div>

        @if (measuredRooms(); as n) {
          <p class="measured">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 12h18"/><path d="M3 8v8"/><path d="M21 8v8"/>
              <path d="M8 10v4"/><path d="M13 10v4"/><path d="M18 10v4"/>
            </svg>
            {{ t(n === 1 ? 'property.card.measuredOne' : 'property.card.measured', { count: n }) }}
          </p>
        }

        <div class="links">
          <a class="see" [routerLink]="['/propiedad', property().id]" (click)="$event.stopPropagation()">
            {{ t('property.card.see') }}
          </a>
          @if (canEdit()) {
            <a class="edit" [routerLink]="['/propiedad', property().id, 'editar']"
              (click)="$event.stopPropagation()">{{ t('property.card.edit') }}</a>
          }
        </div>
      </div>
    </article>
  `,
  styles: [`
    :host { display: block; height: 100%; }
    .pc {
      position: relative; display: grid; grid-template-columns: 124px minmax(0, 1fr); height: 100%;
      background: var(--card); border: 1px solid var(--line); border-radius: var(--r);
      overflow: hidden; cursor: pointer;
      transition: transform var(--dur) var(--ease-out), box-shadow var(--dur) var(--ease-out),
        border-color var(--dur-fast) ease;
    }
    .pc:active { transform: scale(0.99); }
    .pc--sel { border-color: var(--bronze); box-shadow: 0 0 0 1px var(--bronze), var(--shadow); }
    .pc--grid { grid-template-columns: 1fr; grid-template-rows: auto 1fr; }

    .ph { position: relative; background: var(--linen2); overflow: hidden; min-height: 100%; }
    .pc--grid .ph { aspect-ratio: 16 / 10.5; min-height: 0; }
    .ph img { width: 100%; height: 100%; object-fit: cover; transition: transform 600ms var(--ease-out); }
    .ph__plan { position: absolute; inset: 0; margin: auto; width: 62%; color: var(--sand2); }
    .ph__tags {
      position: absolute; left: 10px; top: 10px; right: 10px;
      display: flex; flex-wrap: wrap; gap: 6px;
    }
    .ph__tags .chip { background: var(--scrim); }
    .pc:not(.pc--grid) .ph__tags { left: 6px; top: 6px; }
    .pc:not(.pc--grid) .ph__tags .trust { padding: 2px 7px; }

    .bd { padding: 14px 16px 12px; min-width: 0; display: flex; flex-direction: column; }
    .pc--grid .bd { padding: 16px 18px 14px; }
    .loc {
      display: block; font-size: var(--fs-micro); font-weight: 700; letter-spacing: 0.22em;
      text-transform: uppercase; color: var(--ink3);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .ttl {
      font-size: 20px; line-height: 1.08; margin-top: 5px;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    .pc--grid .ttl { font-size: 25px; }
    .price { font-family: var(--serif); font-size: 20px; font-weight: 500; color: var(--bronze-d); margin-top: 4px; }
    .pc--grid .price { font-size: 22px; margin-top: 6px; }
    .price small { font-family: var(--font); font-size: var(--fs-xs); font-weight: 500; color: var(--ink3); }
    .addr {
      margin-top: 2px; font-size: var(--fs-xs); color: var(--ink2);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .specs {
      display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 10px; padding-top: 10px;
      border-top: 1px solid var(--line); font-size: var(--fs-xs); color: var(--ink2);
    }
    .specs:empty { display: none; }
    .specs span { display: inline-flex; align-items: center; gap: 6px; }
    .specs .i { width: 15px; height: 15px; color: var(--ink3); }
    .measured {
      display: flex; align-items: center; gap: 6px; margin-top: 8px;
      font-size: var(--fs-xs); font-weight: 600; color: var(--slate-ink);
    }
    .measured svg { width: 15px; height: 15px; flex: none; }

    .links { display: flex; flex-wrap: wrap; gap: 0 18px; margin-top: auto; padding-top: 4px; }
    .links a {
      display: inline-flex; align-items: center; min-height: var(--touch);
      font-size: var(--fs-sm); font-weight: 700; text-decoration: none;
    }
    .see { color: var(--bronze-d); }
    .edit { color: var(--ink2); }

    /* Sin mapa al lado, seleccionar no hace nada visible: la tarjeta entera
       abre la ficha. El enlace de editar queda por encima del enlace estirado. */
    .pc--stretch .see::after { content: ''; position: absolute; inset: 0; z-index: 1; }
    .pc--stretch .edit { position: relative; z-index: 2; }

    @media (hover: hover) and (pointer: fine) {
      .pc:hover { transform: translateY(-2px); box-shadow: var(--shadow-lg); }
      .pc:hover .ph img { transform: scale(1.04); }
      .pc--sel:hover { box-shadow: 0 0 0 1px var(--bronze), var(--shadow-lg); }
      .links a:hover { text-decoration: underline; }
    }
    @media (prefers-reduced-motion: reduce) {
      .pc:hover, .pc:active { transform: none; }
      .pc:hover .ph img { transform: none; }
    }
  `],
})
export class PropertyCardComponent {
  private readonly svc = inject(PropertyService);
  private readonly auth = inject(AuthService);

  readonly property = input.required<PropertyCard>();
  readonly selected = input<boolean>(false);
  /** 'list' = tarjeta horizontal compacta; 'grid' = tarjeta vertical con foto grande. */
  readonly layout = input<'list' | 'grid'>('list');
  /** La tarjeta entera abre la ficha (cuando no hay mapa en el que seleccionar). */
  readonly stretch = input<boolean>(false);

  /** Espejo de la política RLS: solo decide si se ve el enlace de editar. */
  readonly canEdit = computed(() =>
    canEditProperty(this.property(), this.auth.session()?.user?.id ?? null, this.auth.role()),
  );

  readonly photo = computed(() => {
    const media = (this.property().property_media ?? [])
      .filter((m) => m.media_type === 'photo')
      .sort((a, b) => a.sort_order - b.sort_order);
    return media.length ? this.svc.photoUrl(media[0].storage_path) : null;
  });

  /** URL embebida del recorrido 3D (Matterport), si existe. */
  readonly tourEmbed = computed(
    () => (this.property().property_media ?? []).find((m) => m.media_type === 'tour_3d')?.embed_url ?? null,
  );

  /**
   * Imagen de la tarjeta: la foto de la propiedad si la hay; si no, la miniatura
   * pública del tour 3D de Matterport; si tampoco, null (se dibuja el plano).
   */
  readonly thumb = computed(() => this.photo() ?? matterportThumb(this.tourEmbed()));

  /** ¿Tiene recorrido 3D? Es media parte del diferenciador. */
  readonly hasTour = computed(() => this.tourEmbed() != null);

  /**
   * Habitaciones medidas en el escaneo 3D (0 = no escaneada todavía).
   * La otra media parte del diferenciador: "dimensiones reales, no estimadas".
   */
  readonly measuredRooms = computed(() => this.property().property_dimensions?.length ?? 0);

  readonly price = computed(() => formatCAD(this.property().price));
  readonly address = computed(() => buildAddress(this.property()));
  /** Barrio si lo hay; si no, la ciudad. Línea de ubicación en versalitas. */
  readonly loc = computed(() => {
    const p = this.property();
    return [p.neighbourhood, p.city].filter(Boolean).join(' · ');
  });
  /** Superficie con la cifra en el formato del idioma activo (signal: se re-formatea). */
  readonly area = computed(() => {
    const p = this.property();
    if (p.area == null) return null;
    // La app solo escribe 'm2' (el área es la suma de las habitaciones escaneadas).
    const unit = !p.area_unit || p.area_unit === 'm2' ? 'm²' : p.area_unit;
    return `${formatNumber(p.area, Number.isInteger(p.area) ? 0 : 1)} ${unit}`;
  });
  /** Clave, no texto: traducirlo aquí lo congelaría en el idioma actual. */
  readonly typeKey = computed(() => propertyTypeKey(this.property().property_type));
}
