import { Component, computed, inject, input, output, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { PropertyCard, PropertyService } from '../properties/property.service';
import { photoPaths } from '../properties/shared/property-media';
import { LanguageService, LOCALES } from '../../core/i18n/language.service';
import { RelojMapa } from './reloj';
import { VisitaDia } from './live-map.model';

export interface Pendiente {
  rol: 'administrador' | 'escaner' | 'cliente';
  cantidad: number;
}

/** Una visita se da por "en curso" durante hora y media desde su inicio. */
const DURACION_VISITA = 90;

/**
 * "Aujourd'hui" de la carte vivante: lo que pasa hoy. En la referencia es la
 * jornada del equipo; en Rentaree, las visitas de escaneo 3D del día (las que
 * RLS deja ver: las propias, las asignadas o todas para el administrador), los
 * anuncios nuevos y, en el bloque oscuro, lo que espera al usuario según su rol.
 */
@Component({
  selector: 'app-lm-today',
  imports: [RouterLink, TranslocoDirective],
  template: `
    <section class="today glass" aria-labelledby="lm-today-h" *transloco="let t">
      <div class="h">
        <h2 id="lm-today-h">{{ t('liveMap.today.title') }}</h2>
        <span>
          {{ t(visitas().length === 1 ? 'liveMap.today.visitsOne' : 'liveMap.today.visits', { count: visitas().length }) }}
          · {{ t(nuevas().length === 1 ? 'liveMap.today.newsOne' : 'liveMap.today.news', { count: nuevas().length }) }}
        </span>
      </div>

      @if (!visitas().length && !nuevas().length) {
        <p class="empty-l">{{ t('liveMap.today.empty') }}</p>
      }
      <ul class="rows">
        @for (v of visitas().slice(0, 4); track v.id) {
          <li>
            <button type="button" class="row" (click)="elegir.emit(v.propertyId)">
              <span class="av av--scan" aria-hidden="true">
                <svg class="i" viewBox="0 0 24 24"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="m12 7 4.5 2.5v5L12 17l-4.5-2.5v-5z"/></svg>
              </span>
              <span class="tx">
                <b>{{ t('liveMap.today.scan', { time: v.hora }) }}</b>
                <small>{{ v.direccion }}</small>
              </span>
              @if (v.estado === 'completado') {
                <svg class="i ok" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7"/></svg>
                <span class="sr-only">{{ t('scan.status.completado') }}</span>
              } @else if (enCurso(v)) {
                <span class="live" aria-hidden="true"></span>
                <span class="sr-only">{{ t('liveMap.today.inProgress') }}</span>
              }
            </button>
          </li>
        }
        @for (p of nuevas().slice(0, visitas().length ? 2 : 4); track p.id) {
          <li>
            <button type="button" class="row" (click)="elegir.emit(p.id)">
              @if (foto(p); as src) {
                <img class="av" [src]="src" alt="" loading="lazy" decoding="async" />
              } @else {
                <span class="av" aria-hidden="true">
                  <svg class="i" viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>
                </span>
              }
              <span class="tx">
                <b>{{ t('liveMap.today.newListing') }} <em>· {{ hace(p.created_at) }}</em></b>
                <small>{{ p.title || p.street }}</small>
              </span>
            </button>
          </li>
        }
      </ul>

      @if (proxima(); as nx) {
        <p class="nx">{{ t('liveMap.today.next', { when: nx.cuando, address: nx.direccion }) }}</p>
      }

      @if (pendiente(); as pd) {
        @switch (pd.rol) {
          @case ('administrador') {
            <a class="pend" routerLink="/admin">
              <span><b class="tnum">{{ pd.cantidad }}</b>{{ t('liveMap.today.pendAdmin') }}</span>
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
            </a>
          }
          @case ('escaner') {
            <a class="pend" routerLink="/escaner">
              <span><b class="tnum">{{ pd.cantidad }}</b>{{ t('liveMap.today.pendScanner') }}</span>
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
            </a>
          }
          @default {
            <a class="pend" routerLink="/quebec-city/nueva">
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
              <span>{{ t('nav.newProperty') }}</span>
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
            </a>
          }
        }
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    .today { border-radius: 18px; padding: 14px; }
    .h { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 0 4px 8px; }
    .h h2 { font-family: var(--serif); font-size: 22px; font-weight: 600; }
    .h span { font-size: 11px; color: var(--ink3); text-align: right; }

    .rows { list-style: none; margin: 0; padding: 0; }
    .row {
      display: flex; align-items: center; gap: 10px; width: 100%; min-height: var(--touch);
      padding: 7px 6px; border: 0; border-radius: 10px; background: none; cursor: pointer;
      font: inherit; color: inherit; text-align: left;
      transition: background-color var(--dur-fast) ease, transform var(--dur-press) var(--ease-out);
    }
    .row:active { transform: scale(0.98); }
    .av {
      display: grid; place-items: center; width: 30px; height: 30px; flex: none; border-radius: 50%;
      object-fit: cover; background: var(--linen2); color: var(--bronze);
    }
    .av .i { width: 15px; height: 15px; }
    .av--scan { background: var(--bronze-soft); }
    .tx { flex: 1; min-width: 0; }
    .tx b { display: block; font-size: 12px; font-weight: 700; }
    .tx em { font-style: normal; font-weight: 500; color: var(--ink3); }
    .tx small { display: block; font-size: 11px; color: var(--ink3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ok { width: 16px; height: 16px; color: var(--sage); }
    .live {
      width: 8px; height: 8px; flex: none; border-radius: 50%; background: var(--sage);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--sage) 18%, transparent);
      animation: pulso 1.6s infinite;
    }
    @keyframes pulso { 50% { box-shadow: 0 0 0 7px color-mix(in srgb, var(--sage) 5%, transparent); } }
    .empty-l { font-size: 12px; color: var(--ink3); padding: 2px 6px 6px; }
    .nx { font-size: 11.5px; color: var(--ink2); padding: 8px 6px; border-top: 1px solid var(--line); margin-top: 6px; }

    .pend {
      display: flex; align-items: center; gap: 10px; margin-top: 6px; padding: 10px 12px;
      border-radius: 12px; background: var(--espresso); color: var(--cream);
      font-size: 12px; text-decoration: none;
      transition: background-color var(--dur-fast) ease, transform var(--dur-press) var(--ease-out);
    }
    .pend:active { transform: scale(0.98); }
    .pend span { flex: 1; }
    .pend b { font-family: var(--serif); font-size: 19px; margin-right: 6px; }
    .pend .i { width: 16px; height: 16px; }
    @media (hover: hover) and (pointer: fine) {
      .row:hover { background: color-mix(in srgb, var(--linen2) 70%, transparent); }
      .pend:hover { background: var(--espresso-2); }
    }
  `],
})
export class LmTodayComponent {
  private readonly svc = inject(PropertyService);
  private readonly reloj = inject(RelojMapa);
  private readonly lang = inject(LanguageService).lang;

  readonly visitas = input<VisitaDia[]>([]);
  readonly nuevas = input<PropertyCard[]>([]);
  readonly proxima = input<{ cuando: string; direccion: string } | null>(null);
  readonly pendiente = input<Pendiente | null>(null);

  readonly elegir = output<string>();

  private readonly rtf = computed(
    () => new Intl.RelativeTimeFormat(LOCALES[this.lang()], { numeric: 'auto', style: 'short' }),
  );

  /** Según el reloj del mapa: al arrastrar la línea del día, la visita "en curso" sigue. */
  enCurso(v: VisitaDia): boolean {
    const m = this.reloj.minuto();
    return m >= v.minuto && m < v.minuto + DURACION_VISITA;
  }

  foto(p: PropertyCard): string | null {
    const [portada] = photoPaths(p);
    return portada ? this.svc.photoUrl(portada) : null;
  }

  /** "il y a 2 h", "hier", "il y a 3 j" en el idioma activo. */
  hace(iso: string): string {
    const min = Math.round((Date.parse(iso) - Date.now()) / 60_000);
    const rtf = this.rtf();
    if (Math.abs(min) < 60) return rtf.format(Math.min(-1, min), 'minute');
    if (Math.abs(min) < 60 * 24) return rtf.format(Math.round(min / 60), 'hour');
    return rtf.format(Math.round(min / 1440), 'day');
  }
}
