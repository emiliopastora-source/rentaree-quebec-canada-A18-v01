import {
  Component,
  NgZone,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
  ChangeDetectionStrategy
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AppHeaderComponent } from '../../core/layout/app-header.component';
import { AuthService } from '../../core/auth/auth.service';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { LanguageService, LOCALES } from '../../core/i18n/language.service';
import { propertyTypeKey } from '../../core/config/constants';
import { buildAddress, formatCAD, formatNumber } from '../../core/util/format';
import { errorMessage } from '../../core/util/errors';
import { PropertyCard, PropertyDetail, PropertyService } from '../properties/property.service';
import { EMPTY_FILTERS } from '../properties/property-filters';
import { measuredRooms, tourEmbed } from '../properties/shared/property-media';
import { ScanRequestFull, ScanService } from '../scanning/scan.service';
import { LiveMapComponent, Punto, Relleno } from './live-map.component';
import { LmRailComponent } from './lm-rail.component';
import { LmClockComponent } from './lm-clock.component';
import { LmTodayComponent, Pendiente } from './lm-today.component';
import { LmSheetComponent } from './lm-sheet.component';
import { LmTimelineComponent } from './lm-timeline.component';
import { AccesoCiudad, TECLAS_RESERVADAS, VisitaDia } from './live-map.model';
import { RelojMapa, ZONA_MONTREAL, diaMontreal, horaDe, minutoMontreal } from './reloj';

/** Paso de la visita guiada: datos, no texto (el texto sale del idioma activo al pintarse). */
interface PasoTour {
  tipo: 'intro' | 'propiedad' | 'fin';
  property?: PropertyCard;
  dur: number;
}

const MAX_PASOS = 8;

/** Tablas publicadas en supabase_realtime para esta pantalla (migración realtime_carte_vivante). */
const TABLAS_VIVAS = ['properties', 'property_media', 'scan_requests'] as const;
/** Una ráfaga de cambios (un anuncio con sus fotos) se agrupa en una sola recarga. */
const ESPERA_RECARGA = 600;
let canales = 0;

/**
 * Carte vivante: la pantalla de entrada tras el login, y pública (también la
 * ve un visitante sin sesión, con los anuncios disponibles). Es la "Carte vivante"
 * de la referencia (agencia-inmobiliaria, #map) sobre el mapa real de Quebec:
 * mapa a sangre con las piezas flotando encima.
 *
 * - izquierda: el lugar, accesos rápidos y las propiedades a alquilar;
 * - arriba: el reloj de Montréal (lectura, velocidad, luz);
 * - derecha: "Aujourd'hui" o, con una propiedad elegida, su ficha;
 * - abajo: la línea del día y los controles, con la visita guiada.
 *
 * En móvil la lista pasa a una tira de tarjetas sobre la barra inferior y la
 * ficha a una hoja; "Aujourd'hui" y la línea del día no caben y no se muestran.
 */
@Component({
  selector: 'app-live-map-page',
  imports: [
    TranslocoDirective, MatTooltipModule, AppHeaderComponent, LiveMapComponent,
    LmRailComponent, LmClockComponent, LmTodayComponent, LmSheetComponent, LmTimelineComponent,
  ],
  providers: [RelojMapa],
  template: `
    <ng-container *transloco="let t">
      <app-header />

      <main id="main" class="lm" [class.lm--tour]="enTour()" [class.lm--sheet]="!!seleccionada()"
        [class.lm--hoy]="conHoy()" [class.lm--movil]="movil()" (keydown)="teclado($event)">
        <h1 class="sr-only">{{ t('liveMap.title') }}</h1>

        <app-live-map
          [properties]="propiedades()" [selectedId]="resaltado()"
          [minuto]="reloj.minuto()" [sol]="reloj.sol()" [fase]="reloj.fase()"
          [relleno]="relleno()" [etiqueta]="t('liveMap.mapLabel')"
          (markerSelect)="seleccionar($event)" (listo)="mapaListo()" (interaccion)="detenerTour()" />

        <p class="lm-err msg msg--error" role="alert">@if (errorKey(); as k) { {{ t(k) }} @if (errorText()) { ({{ errorText() }}) } }</p>

        @if (!(movil() && seleccionada())) {
          <app-lm-rail class="lm-rail"
            [movil]="movil()" [propiedades]="propiedades()" [selectedId]="selectedId()"
            [ciudades]="ciudades()" [titulo]="titulo()" [cargando]="cargando()"
            (elegir)="seleccionar($event)" (verTodo)="verTodo()" (ciudad)="irACiudad($event)" />
        }

        <app-lm-clock class="lm-clock" [modo]="modoReloj()" />

        @if (conHoy()) {
          <app-lm-today class="lm-today"
            [visitas]="visitasHoy()" [nuevas]="nuevas()" [proxima]="proxima()" [pendiente]="pendiente()"
            (elegir)="seleccionar($event)" />
        }

        @if (seleccionada(); as p) {
          <app-lm-sheet class="lm-sheet" [property]="p" [detalle]="detalle()" (cerrar)="cerrar()" />
        }

        @if (conLinea()) {
          <app-lm-timeline class="lm-tl" [visitas]="visitasHoy()" (elegir)="seleccionar($event)" />
        }

        <div class="lm-nav glass" role="group" [attr.aria-label]="t('liveMap.nav.label')">
          <button type="button" class="tap-44" (click)="mapa().zoom(1)"
            [attr.aria-label]="t('liveMap.nav.zoomIn')" [matTooltip]="t('liveMap.nav.zoomIn') + ' (Z)'">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
          </button>
          <button type="button" class="tap-44" (click)="mapa().zoom(-1)"
            [attr.aria-label]="t('liveMap.nav.zoomOut')" [matTooltip]="t('liveMap.nav.zoomOut') + ' (X)'">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>
          </button>
          @if (!movil()) {
            <i class="sep" aria-hidden="true"></i>
            <button type="button" class="tap-44" (click)="mapa().girar(-30)"
              [attr.aria-label]="t('liveMap.nav.rotateLeft')" [matTooltip]="t('liveMap.nav.rotateLeft') + ' (Q)'">
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/></svg>
            </button>
            <button type="button" class="tap-44" (click)="mapa().girar(30)"
              [attr.aria-label]="t('liveMap.nav.rotateRight')" [matTooltip]="t('liveMap.nav.rotateRight') + ' (E)'">
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4h-4"/></svg>
            </button>
          }
          <i class="sep" aria-hidden="true"></i>
          <button type="button" class="tap-44" (click)="verTodo()"
            [attr.aria-label]="t('liveMap.rail.overview')" [matTooltip]="t('liveMap.rail.overview') + ' (O)'">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/><circle cx="12" cy="12" r="2.5"/></svg>
          </button>
          <button type="button" class="tour" [class.on]="enTour()" (click)="alternarTour()"
            [attr.aria-label]="movil() ? t(enTour() ? 'liveMap.tour.stop' : 'liveMap.tour.start') : null">
            @if (enTour()) {
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h10v10H7z"/></svg>
            } @else {
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
            }
            @if (!movil()) {
              <span>{{ t(enTour() ? 'liveMap.tour.stop' : 'liveMap.tour.start') }}</span>
              <span class="kbd kbd--osc" aria-hidden="true">T</span>
            }
          </button>
        </div>

        @if (pasoActual(); as s) {
          <div class="lm-cap">
            <p class="k">{{ t('liveMap.tour.step', { n: tourIndice() + 1, total: tourPasos().length }) }} · {{ capK(s, t) }}</p>
            <p class="tt">{{ capT(s) }}</p>
            @if (s.property; as p) {
              <p class="s"><span class="dot" aria-hidden="true"></span><span>{{ t('property.status.' + p.status) }} · <span class="tnum">{{ precio(p) }}</span>{{ t('property.perMonth') }}</span></p>
              <p class="f">{{ hechos(p, t) }}</p>
            } @else {
              <p class="f">{{ s.tipo === 'intro' ? t('liveMap.tour.introFoot', { count: propiedades().length }) : t('liveMap.tour.outroFoot') }}</p>
            }
            @for (k of [tourIndice()]; track k) {
              <div class="b" aria-hidden="true"><i [style.animation-duration.ms]="s.dur" [class.parado]="tourPausa()"></i></div>
            }
            <div class="a">
              <button type="button" (click)="pausarTour()">
                @if (tourPausa()) {
                  <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>{{ t('liveMap.tour.resume') }}
                } @else {
                  <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg>{{ t('liveMap.clock.pause') }}
                }
              </button>
              <button type="button" (click)="detenerTour()">
                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>{{ t('liveMap.tour.stop') }}
                <span class="kbd kbd--osc" aria-hidden="true">Esc</span>
              </button>
            </div>
          </div>
        }
        <p class="sr-only" role="status">@if (pasoActual(); as s) { {{ t('liveMap.tour.step', { n: tourIndice() + 1, total: tourPasos().length }) }} : {{ capT(s) }} }</p>
      </main>
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    .lm {
      position: relative; overflow: hidden; overscroll-behavior: none;
      height: calc(100dvh - var(--top) - env(safe-area-inset-top, 0px));
    }
    .lm-err { position: absolute; top: 84px; left: 50%; transform: translateX(-50%); z-index: 7; max-width: min(520px, calc(100% - 32px)); }

    .lm-rail {
      position: absolute; top: 16px; left: 16px; bottom: 16px; width: 252px; z-index: 4;
      transition: transform var(--dur-slow) var(--ease-drawer), opacity var(--dur) ease;
    }
    .lm-clock {
      position: absolute; top: 16px; left: 284px; right: 16px; z-index: 5;
      width: max-content; max-width: calc(100% - 300px); margin-inline: auto;
    }
    .lm--hoy .lm-clock { right: 322px; }
    .lm--sheet .lm-clock { right: 402px; }
    .lm-today { position: absolute; top: 16px; right: 16px; width: 290px; z-index: 4; }
    .lm-sheet { position: absolute; top: 16px; right: 16px; bottom: 16px; width: 370px; z-index: 6; }
    .lm-tl { position: absolute; bottom: 18px; left: 284px; right: 362px; max-width: 700px; margin-inline: auto; z-index: 5; }
    .lm--sheet .lm-tl { right: 764px; }

    .lm-nav {
      position: absolute; right: 16px; bottom: 18px; z-index: 6;
      display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: var(--pill);
    }
    .lm--sheet .lm-nav { right: 402px; }
    .lm-nav button {
      display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 0;
      border-radius: var(--pill); background: none; color: var(--ink2); cursor: pointer; font: inherit;
      transition: background-color var(--dur-fast) ease, color var(--dur-fast) ease, transform var(--dur-press) var(--ease-out);
    }
    .lm-nav button:active { transform: scale(0.95); }
    .lm-nav .i { width: 17px; height: 17px; }
    .lm-nav .sep { width: 1px; height: 18px; margin: 0 3px; background: var(--line2); }
    .lm-nav .tour {
      display: flex; gap: 7px; width: auto; padding: 0 12px 0 11px;
      background: var(--espresso); color: var(--cream); font-size: 12px; font-weight: 600; white-space: nowrap;
    }
    .lm-nav .tour.on { background: var(--bronze); }
    .lm-nav .tour .i { width: 14px; height: 14px; }
    .kbd--osc { background: transparent; color: color-mix(in srgb, var(--cream) 60%, transparent); border-color: color-mix(in srgb, var(--cream) 28%, transparent); }
    @media (hover: hover) and (pointer: fine) {
      .lm-nav button:not(.tour):hover { background: var(--linen); color: var(--ink); }
      .lm-nav .tour:hover { background: var(--espresso-2); }
      .lm-nav .tour.on:hover { background: var(--bronze-d); }
    }

    /* Visita guiada: el panel se retira y el mapa ocupa todo. */
    .lm--tour .lm-rail { transform: translateX(-290px); opacity: 0; pointer-events: none; }
    .lm-cap {
      position: absolute; left: 28px; bottom: 28px; width: 380px; z-index: 8;
      padding: 18px 20px 14px; border-radius: 18px; color: var(--cream);
      background: color-mix(in srgb, var(--espresso) 86%, transparent);
      backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
      box-shadow: 0 20px 60px rgb(0 0 0 / 0.3);
      transition: opacity var(--dur-slow) ease, transform var(--dur-slow) var(--ease-out);
    }
    @starting-style { .lm-cap { opacity: 0; transform: translateY(14px); } }
    .lm-cap .k { font-size: 9.5px; letter-spacing: 0.22em; text-transform: uppercase; color: var(--bronze-l); font-weight: 700; }
    .lm-cap .tt { font-family: var(--serif); font-size: 34px; font-weight: 500; line-height: 1.05; margin-top: 6px; }
    .lm-cap .s { display: flex; align-items: center; gap: 7px; font-size: 13px; margin-top: 6px; color: var(--linen); }
    .lm-cap .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--sage); }
    .lm-cap .f { font-size: 12px; line-height: 1.5; margin-top: 8px; color: color-mix(in srgb, var(--cream) 70%, transparent); }
    .lm-cap .b { height: 2px; margin-top: 14px; overflow: hidden; border-radius: 2px; background: color-mix(in srgb, var(--cream) 15%, transparent); }
    .lm-cap .b i { display: block; height: 100%; background: var(--bronze-l); transform-origin: 0 50%; animation: llenar linear forwards; }
    .lm-cap .b i.parado { animation-play-state: paused; }
    @keyframes llenar { from { transform: scaleX(0); } to { transform: scaleX(1); } }
    .lm-cap .a { display: flex; gap: 6px; margin-top: 10px; }
    .lm-cap .a button {
      display: flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 11px;
      border: 1px solid color-mix(in srgb, var(--cream) 25%, transparent); border-radius: var(--pill);
      background: none; color: var(--cream); font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer;
    }
    .lm-cap .a .i { width: 13px; height: 13px; }

    /* Móvil: tira de tarjetas, controles en columna y ficha en hoja inferior. */
    @media (max-width: 759px) {
      .lm-clock { top: 12px; left: 12px; right: auto; margin: 0; max-width: calc(100% - 24px); }
      .lm-rail {
        top: auto; left: 0; right: 0; width: auto;
        bottom: calc(66px + env(safe-area-inset-bottom, 0px) + 12px);
      }
      .lm--tour .lm-rail { transform: none; }
      .lm-nav {
        flex-direction: column; right: 12px; border-radius: 24px;
        bottom: calc(66px + env(safe-area-inset-bottom, 0px) + 112px);
      }
      .lm--sheet .lm-nav { display: none; }
      .lm-nav button { width: 44px; height: 44px; }
      .lm-nav .tour { width: 44px; padding: 0; justify-content: center; }
      .lm-nav .sep { width: 18px; height: 1px; margin: 3px 0; }
      .lm-sheet {
        top: auto; left: 0; right: 0; width: auto;
        bottom: calc(66px + env(safe-area-inset-bottom, 0px));
        /* Altura fija (no max-height): la hoja deja ver el mapa encima y su
           contenido se desplaza dentro. El relleno del mapa la acompaña. */
        height: 52%;
      }
      .lm-cap { left: 12px; right: 12px; width: auto; bottom: calc(66px + env(safe-area-inset-bottom, 0px) + 12px); }
      .lm-cap .tt { font-size: 28px; }
    }
  `],
})
export class LiveMapPageComponent implements OnInit, OnDestroy {
  private readonly svc = inject(PropertyService);
  private readonly scans = inject(ScanService);
  private readonly auth = inject(AuthService);
  private readonly zone = inject(NgZone);
  private readonly sb = inject(SupabaseService).client;
  private readonly lang = inject(LanguageService).lang;
  readonly reloj = inject(RelojMapa);

  readonly mapa = viewChild.required(LiveMapComponent);

  readonly propiedades = signal<PropertyCard[]>([]);
  private readonly solicitudes = signal<ScanRequestFull[]>([]);
  readonly cargando = signal(true);
  readonly errorKey = signal<string | null>(null);
  readonly errorText = signal<string | null>(null);
  readonly selectedId = signal<string | null>(null);
  readonly detalle = signal<PropertyDetail | null>(null);

  private readonly vw = signal(window.innerWidth);
  private readonly vh = signal(window.innerHeight);
  readonly movil = computed(() => this.vw() < 760);

  // --- Visita guiada ---
  readonly tourPasos = signal<PasoTour[]>([]);
  readonly tourIndice = signal(-1);
  readonly tourPausa = signal(false);
  readonly enTour = computed(() => this.tourIndice() >= 0);
  readonly pasoActual = computed(() => this.tourPasos()[this.tourIndice()] ?? null);
  private tourTimer?: ReturnType<typeof setTimeout>;
  private orbitaTimer?: ReturnType<typeof setTimeout>;
  private pasoDesde = 0;
  private pasoRestante = 0;

  // --- Disposición ---
  readonly seleccionada = computed(() => {
    const id = this.selectedId();
    return id && !this.enTour() ? this.propiedades().find((p) => p.id === id) ?? null : null;
  });
  /** Pin destacado: el de la visita guiada o el elegido. */
  readonly resaltado = computed(() => this.pasoActual()?.property?.id ?? this.selectedId());
  readonly conHoy = computed(() => this.vw() >= 1200 && !this.seleccionada() && !this.enTour());
  readonly conLinea = computed(
    () => !this.movil() && !this.enTour() && this.vw() >= 1100 && !(this.seleccionada() && this.vw() < 1500),
  );
  readonly modoReloj = computed<'completo' | 'medio' | 'movil'>(() => {
    if (this.movil()) return 'movil';
    const libre = this.vw() - 284 - (this.seleccionada() ? 402 : this.conHoy() ? 322 : 16);
    return libre >= 660 ? 'completo' : 'medio';
  });
  readonly relleno = computed<Relleno>(() => {
    if (this.enTour()) return { top: 80, right: 40, bottom: this.movil() ? 260 : 60, left: 40 };
    if (this.movil()) {
      const abajo = this.seleccionada() ? Math.round(this.vh() * 0.55) : 200;
      return { top: 70, right: 64, bottom: abajo, left: 16 };
    }
    const derecha = this.seleccionada() ? 402 : this.conHoy() ? 322 : 60;
    return { top: 90, right: derecha, bottom: 110, left: 284 };
  });

  // --- Datos derivados ---
  private readonly puntos = computed<Punto[]>(() =>
    this.propiedades()
      .filter((p) => p.latitude != null && p.longitude != null)
      .map((p) => ({ lat: p.latitude as number, lng: p.longitude as number })),
  );

  /** Las dos ciudades con más propiedades, con su centro y una tecla libre. */
  readonly ciudades = computed<AccesoCiudad[]>(() => {
    const grupos = new Map<string, { n: number; lat: number; lng: number }>();
    for (const p of this.propiedades()) {
      if (p.latitude == null || p.longitude == null) continue;
      const g = grupos.get(p.city) ?? { n: 0, lat: 0, lng: 0 };
      grupos.set(p.city, { n: g.n + 1, lat: g.lat + p.latitude, lng: g.lng + p.longitude });
    }
    const usadas = new Set(TECLAS_RESERVADAS);
    return [...grupos.entries()]
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 2)
      .map(([nombre, g]) => {
        const letra = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').charAt(0).toLowerCase();
        const tecla = /[a-z]/.test(letra) && !usadas.has(letra) ? letra : null;
        if (tecla) usadas.add(tecla);
        return { nombre, cantidad: g.n, centro: { lat: g.lat / g.n, lng: g.lng / g.n }, tecla };
      });
  });
  /** Nombre propio del lugar (no se traduce); Montréal mientras no hay datos. */
  readonly titulo = computed(() => this.ciudades()[0]?.nombre ?? 'Montréal');

  readonly visitasHoy = computed<VisitaDia[]>(() => {
    this.reloj.sol(); // a medianoche, "hoy" cambia
    const hoy = diaMontreal();
    const loc = LOCALES[this.lang()];
    return this.solicitudes()
      .filter((r) => r.scheduled_at && (r.status === 'agendado' || r.status === 'completado'))
      .filter((r) => diaMontreal(new Date(r.scheduled_at as string)) === hoy)
      .map((r) => {
        const minuto = minutoMontreal(new Date(r.scheduled_at as string));
        return {
          id: r.id,
          propertyId: r.property_id,
          minuto,
          hora: horaDe(minuto, loc),
          direccion: r.properties ? buildAddress(r.properties) : '',
          estado: r.status as 'agendado' | 'completado',
        };
      })
      .sort((a, b) => a.minuto - b.minuto);
  });

  /** Anuncios de los últimos 7 días, del más nuevo al más viejo. */
  readonly nuevas = computed(() => {
    const limite = Date.now() - 7 * 86_400_000;
    return this.propiedades().filter((p) => Date.parse(p.created_at) >= limite).slice(0, 4);
  });

  readonly proxima = computed(() => {
    const ahora = Date.now();
    const r = this.solicitudes()
      .filter((x) => x.status === 'agendado' && x.scheduled_at && Date.parse(x.scheduled_at) > ahora)
      .sort((a, b) => Date.parse(a.scheduled_at as string) - Date.parse(b.scheduled_at as string))[0];
    if (!r) return null;
    // En hora de Montréal, como el reloj y las visitas de hoy del mismo panel
    // (formatDateParts usaría la zona del navegador).
    const d = new Date(r.scheduled_at as string);
    const loc = LOCALES[this.lang()];
    const dia = new Intl.DateTimeFormat(loc, { timeZone: ZONA_MONTREAL, day: 'numeric', month: 'short' }).format(d);
    return {
      cuando: `${dia} · ${horaDe(minutoMontreal(d), loc)}`,
      direccion: r.properties ? buildAddress(r.properties) : '',
    };
  });

  readonly pendiente = computed<Pendiente | null>(() => {
    const rol = this.auth.role();
    const uid = this.auth.session()?.user?.id;
    const rs = this.solicitudes();
    if (rol === 'administrador') {
      const n = rs.filter((r) => !r.scanner_id && r.status === 'solicitado').length;
      return n ? { rol, cantidad: n } : null;
    }
    if (rol === 'escaner') {
      const n = rs.filter((r) => r.scanner_id === uid && (r.status === 'solicitado' || r.status === 'agendado')).length;
      return n ? { rol, cantidad: n } : null;
    }
    return { rol: 'cliente', cantidad: 0 };
  });

  private listo = false;
  private encuadrado = false;
  private ultimaCarga = 0;
  private alRedimensionar = () => {
    this.vw.set(window.innerWidth);
    this.vh.set(window.innerHeight);
  };
  // Respaldo de Realtime: con la pestaña oculta el socket puede caerse.
  private alVolver = () => {
    if (document.visibilityState === 'visible' && Date.now() - this.ultimaCarga > 60_000) void this.cargar();
  };

  ngOnInit(): void {
    void this.cargar();
    this.escuchar();
    window.addEventListener('resize', this.alRedimensionar);
    document.addEventListener('visibilitychange', this.alVolver);
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.alRedimensionar);
    document.removeEventListener('visibilitychange', this.alVolver);
    clearTimeout(this.tourTimer);
    clearTimeout(this.orbitaTimer);
    clearTimeout(this.recargaTimer);
    if (this.canal) void this.sb.removeChannel(this.canal);
  }

  // --- En vivo (Supabase Realtime) ---

  private canal: RealtimeChannel | null = null;
  private recargaTimer?: ReturnType<typeof setTimeout>;
  /** Propiedades tocadas desde la última recarga: si una es la abierta, su ficha se refresca. */
  private tocadas = new Set<string>();
  private suscritoAntes = false;

  /**
   * Escucha los cambios de las tablas del mapa. El evento no se usa como dato:
   * solo dispara una recarga por la API normal, así que lo que se pinta sigue
   * pasando por RLS (Realtime, además, solo entrega las filas que el usuario
   * puede leer). El nombre del canal es único por visita: supabase-js devuelve
   * el canal existente si el nombre coincide, y el de la visita anterior puede
   * seguir cerrándose.
   */
  private escuchar(): void {
    this.zone.runOutsideAngular(() => {
      let canal = this.sb.channel(`carte-vivante-${++canales}`);
      for (const table of TABLAS_VIVAS) {
        canal = canal.on('postgres_changes', { event: '*', schema: 'public', table }, (c) => this.alCambiar(c));
      }
      this.canal = canal.subscribe((estado) => {
        if (estado !== 'SUBSCRIBED') return;
        // Tras una reconexión se pudieron perder eventos: se recarga una vez.
        if (this.suscritoAntes) this.programarRecarga();
        this.suscritoAntes = true;
      });
    });
  }

  private alCambiar(c: RealtimePostgresChangesPayload<{ id?: string; property_id?: string }>): void {
    // En un DELETE con RLS, old solo trae la clave primaria.
    const fila: { id?: string; property_id?: string } = c.eventType === 'DELETE' ? c.old : c.new;
    const id = c.table === 'properties' ? fila.id : fila.property_id;
    if (id) this.tocadas.add(id);
    this.programarRecarga();
  }

  private programarRecarga(): void {
    clearTimeout(this.recargaTimer);
    this.recargaTimer = setTimeout(() => this.zone.run(() => void this.recargar()), ESPERA_RECARGA);
  }

  private async recargar(): Promise<void> {
    const tocadas = this.tocadas;
    this.tocadas = new Set();
    await this.cargar();
    const id = this.selectedId();
    if (!id || !tocadas.has(id) || this.detalle()?.id !== id) return;
    try {
      const d = await this.svc.getById(id);
      if (this.selectedId() === id) this.detalle.set(d);
    } catch {
      // La ficha corta ya se actualizó con la lista.
    }
  }

  async cargar(): Promise<void> {
    this.errorKey.set(null);
    this.errorText.set(null);
    try {
      const uid = this.auth.session()?.user?.id ?? null;
      const [props, reqs] = await Promise.all([
        this.svc.search(EMPTY_FILTERS, uid),
        // "Aujourd'hui" es secundario: si falla, el mapa sigue. Sin sesión no
        // hay visitas que ver (RLS no da ninguna a anon): ni se piden.
        uid ? this.scans.listRequests().catch(() => [] as ScanRequestFull[]) : ([] as ScanRequestFull[]),
      ]);
      this.propiedades.set(props);
      this.solicitudes.set(reqs);
      this.ultimaCarga = Date.now();
    } catch (e) {
      this.errorKey.set('liveMap.errors.load');
      this.errorText.set(errorMessage(e, '') || null);
    } finally {
      this.cargando.set(false);
      this.encuadrar();
    }
  }

  mapaListo(): void {
    this.listo = true;
    this.encuadrar();
  }

  /** Primer encuadre: cuando ya están el mapa y los datos. */
  private encuadrar(): void {
    if (!this.listo || this.cargando() || this.encuadrado) return;
    this.encuadrado = true;
    this.mapa().verTodo(this.puntos(), this.relleno(), 2200);
  }

  // --- Selección ---

  async seleccionar(id: string): Promise<void> {
    this.detenerTour();
    this.selectedId.set(id);
    const p = this.propiedades().find((x) => x.id === id);
    if (!p) return;
    if (p.latitude != null && p.longitude != null) {
      this.mapa().volarA({ lat: p.latitude, lng: p.longitude }, this.relleno(), { zoom: 16.2, pitch: 60 });
    }
    if (this.detalle()?.id === id || !measuredRooms(p)) return;
    try {
      const d = await this.svc.getById(id);
      if (this.selectedId() === id) this.detalle.set(d);
    } catch {
      // Las habitaciones son un extra de la ficha corta; la completa sigue a un clic.
    }
  }

  cerrar(): void {
    this.selectedId.set(null);
  }

  verTodo(): void {
    this.detenerTour();
    this.cerrar();
    this.mapa().verTodo(this.puntos(), this.relleno());
  }

  irACiudad(c: AccesoCiudad): void {
    this.detenerTour();
    this.cerrar();
    this.mapa().volarA(c.centro, this.relleno(), { zoom: 12.6, pitch: 50 });
  }

  // --- Visita guiada ---

  alternarTour(): void {
    if (this.enTour()) this.detenerTour();
    else this.iniciarTour();
  }

  private iniciarTour(): void {
    const conPin = this.propiedades().filter((p) => p.latitude != null && p.longitude != null);
    this.tourPasos.set([
      { tipo: 'intro', dur: 6000 },
      ...conPin.slice(0, MAX_PASOS).map((property) => ({ tipo: 'propiedad' as const, property, dur: 7000 })),
      { tipo: 'fin', dur: 5000 },
    ]);
    this.tourPausa.set(false);
    this.irAPaso(0);
  }

  private irAPaso(i: number): void {
    const paso = this.tourPasos()[i];
    if (!paso) {
      this.detenerTour();
      this.mapa().verTodo(this.puntos(), this.relleno(), 2400);
      return;
    }
    this.tourIndice.set(i);
    clearTimeout(this.orbitaTimer);
    const mapa = this.mapa();
    if (paso.property) {
      const p = paso.property;
      mapa.volarA({ lat: p.latitude as number, lng: p.longitude as number }, this.relleno(), {
        zoom: 16.6, pitch: 62, bearing: -20 + (i % 2 ? 35 : -35), duration: 3000,
      });
      this.orbitaTimer = setTimeout(() => mapa.orbitar(24, paso.dur - 3200), 3100);
    } else {
      mapa.verTodo(this.puntos(), this.relleno(), 2600);
    }
    this.pasoRestante = paso.dur;
    this.programar();
  }

  private programar(): void {
    clearTimeout(this.tourTimer);
    this.pasoDesde = Date.now();
    this.zone.runOutsideAngular(() => {
      this.tourTimer = setTimeout(() => this.zone.run(() => this.irAPaso(this.tourIndice() + 1)), this.pasoRestante);
    });
  }

  pausarTour(): void {
    if (!this.enTour()) return;
    if (this.tourPausa()) {
      this.tourPausa.set(false);
      this.programar();
    } else {
      clearTimeout(this.tourTimer);
      clearTimeout(this.orbitaTimer);
      this.mapa().parar();
      this.pasoRestante -= Date.now() - this.pasoDesde;
      this.tourPausa.set(true);
    }
  }

  detenerTour(): void {
    if (!this.enTour()) return;
    clearTimeout(this.tourTimer);
    clearTimeout(this.orbitaTimer);
    this.tourIndice.set(-1);
    this.tourPausa.set(false);
  }

  // Textos del rótulo: se calculan al pintar, en el idioma activo.
  capK(s: PasoTour, t: (k: string, p?: object) => string): string {
    return s.property ? t(propertyTypeKey(s.property.property_type)) : t('liveMap.title');
  }

  capT(s: PasoTour): string {
    if (s.property) return s.property.title?.trim() || s.property.street;
    return s.tipo === 'intro' ? this.titulo() : 'Rentaree';
  }

  precio(p: PropertyCard): string {
    return formatCAD(p.price);
  }

  hechos(p: PropertyCard, t: (k: string, p?: object) => string): string {
    const partes: string[] = [];
    if (p.bedrooms != null) partes.push(`${p.bedrooms} ${t('property.card.bedroomsShort')}`);
    if (p.bathrooms != null) partes.push(`${p.bathrooms} ${t('property.card.bathroomsShort')}`);
    if (p.area != null) partes.push(`${formatNumber(p.area, Number.isInteger(p.area) ? 0 : 1)} m²`);
    const extra: string[] = [];
    if (tourEmbed(p)) extra.push(t('property.card.badge3d'));
    const n = measuredRooms(p);
    if (n) extra.push(t(n === 1 ? 'property.card.measuredOne' : 'property.card.measured', { count: n }));
    return partes.join(' · ') + (extra.length ? ' — ' + extra.join(' · ') : '');
  }

  // --- Teclado ---

  /**
   * Atajos de la referencia (1–9, O, Z/X, Q/E, T, N, Esc). Solo con el foco
   * dentro del mapa vivo (WCAG 2.1.4): el listener está en el main, no en
   * el documento. Espacio solo sobre el lienzo, donde no activa ningún botón.
   */
  teclado(ev: KeyboardEvent): void {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const el = ev.target as HTMLElement;
    if (el.closest('input, textarea, select, [contenteditable], [role=slider]')) return;
    const k = ev.key.toLowerCase();
    const mapa = this.mapa();
    let usada = true;

    if (k === 'escape') {
      if (this.enTour()) this.detenerTour();
      else if (this.selectedId()) this.cerrar();
      else usada = false;
    } else if (/^[1-9]$/.test(k)) {
      const p = this.propiedades()[Number(k) - 1];
      if (p) void this.seleccionar(p.id);
    } else if (k === ' ' && el.classList.contains('maplibregl-canvas')) {
      if (this.enTour()) this.pausarTour();
      else this.reloj.alternar();
    } else if (k === 'o') this.verTodo();
    else if (k === 'z') mapa.zoom(1);
    else if (k === 'x') mapa.zoom(-1);
    else if (k === 'q') mapa.girar(-30);
    else if (k === 'e') mapa.girar(30);
    else if (k === 't') this.alternarTour();
    else if (k === 'n') this.reloj.ciclarLuz();
    else {
      const c = this.ciudades().find((x) => x.tecla === k);
      if (c) this.irACiudad(c);
      else usada = false;
    }
    if (usada) ev.preventDefault();
  }
}
