import {
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  TemplateRef,
  ViewContainerRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
  ChangeDetectionStrategy
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { MatBottomSheet, MatBottomSheetModule, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectChange, MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AuthService } from '../../../core/auth/auth.service';
import { OpcionesBusqueda, PropertyService, PropertyCard } from '../property.service';
import { PropertyFilters, EMPTY_FILTERS } from '../property-filters';
import { PROPERTY_TYPES, DEFAULT_MAP_CENTER } from '../../../core/config/constants';
import { PropertyType } from '../../../core/models/database.types';
import { PropertyListComponent } from './property-list.component';
import { PropertyMapComponent } from './property-map.component';
import { PropertyCardComponent } from '../shared/property-card.component';
import { AppHeaderComponent } from '../../../core/layout/app-header.component';

/**
 * Tres vistas: solo tarjetas (por defecto), tarjetas + mapa (ventana dividida)
 * y solo mapa. La vista va en la URL (?vista=dividida|mapa) para que "atrás"
 * desde una ficha la recupere; una visita nueva abre siempre en tarjetas.
 */
type ViewMode = 'tarjetas' | 'dividida' | 'mapa';
const VISTAS: readonly ViewMode[] = ['tarjetas', 'dividida', 'mapa'];
type SortMode = 'relevantes' | 'cerca' | 'recientes' | 'precio-asc' | 'precio-desc';
const ORDENES: readonly SortMode[] = ['relevantes', 'cerca', 'recientes', 'precio-asc', 'precio-desc'];
const VALORES_TIPO = PROPERTY_TYPES.map((t) => t.value);
/** Tarjetas por página: cabe justo en 2, 3 o 4 columnas. */
const PAGINA = 24;

/** Número de un parámetro de la URL, o null si falta o no es un número ≥ 0. */
function numeroDeUrl(v: string | null): number | null {
  if (v == null || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

@Component({
  selector: 'app-quebec-city',
  imports: [
    RouterLink,
    NgTemplateOutlet,
    TranslocoDirective,
    MatBottomSheetModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatChipsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatTooltipModule,
    PropertyListComponent,
    PropertyMapComponent,
    PropertyCardComponent,
    AppHeaderComponent,
  ],
  template: `
    <ng-container *transloco="let tr">
    <app-header />

    <main id="main" class="main">
      <h1 class="sr-only">{{ tr('property.list.heading') }}</h1>

      @if (auth.needsProfileCompletion()) {
        <p class="msg notice">
          <span>{{ tr('property.notice.completePhone') }}
            <a routerLink="/completar-perfil">{{ tr('property.notice.completeNow') }}</a></span>
        </p>
      }

      <div class="tools tools-dense">
        <!-- La búsqueda es la acción primaria del patrón marketplace. -->
        <mat-form-field class="search">
          <svg matIconPrefix class="i search__i" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>
          </svg>
          <input matInput type="search" enterkeyhint="search" autocomplete="off"
            [attr.aria-label]="tr('property.search.label')"
            [placeholder]="tr('property.search.placeholder')"
            [value]="filters().text" (input)="onText($any($event.target).value)" />
        </mat-form-field>

        <!-- Bajo 1600px solo iconos: el texto sigue ahí para el lector de pantalla y en el tooltip. -->
        <mat-button-toggle-group class="view" hideSingleSelectionIndicator
          [value]="mode()" (change)="setMode($event.value)" [attr.aria-label]="tr('property.view.label')">
          <mat-button-toggle value="tarjetas" [matTooltip]="tr('property.view.cards')" [matTooltipDisabled]="withLabels()">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/>
              <rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>
            </svg>
            <span class="view__t">{{ tr('property.view.cards') }}</span>
          </mat-button-toggle>
          <mat-button-toggle value="dividida" [matTooltip]="tr('property.view.split')" [matTooltipDisabled]="withLabels()">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M11 4v16"/>
              <path d="M6 8.5h2M6 12h2M6 15.5h2"/><path d="M16 15s-2-1.9-2-3.4a2 2 0 0 1 4 0c0 1.5-2 3.4-2 3.4z"/>
            </svg>
            <span class="view__t">{{ tr('property.view.split') }}</span>
          </mat-button-toggle>
          <mat-button-toggle value="mapa" [matTooltip]="tr('property.view.map')" [matTooltipDisabled]="withLabels()">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14"/><path d="M15 6v14"/>
            </svg>
            <span class="view__t">{{ tr('property.view.map') }}</span>
          </mat-button-toggle>
        </mat-button-toggle-group>

        <div class="quick">
          <button mat-stroked-button type="button" class="fbtn" (click)="openFilters()"
            [attr.aria-expanded]="compact() ? null : filtersOpen()"
            [attr.aria-controls]="compact() ? null : 'panel-filtros'"
            [attr.aria-haspopup]="compact() ? 'dialog' : null">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h10"/><path d="M18 7h2"/><circle cx="16" cy="7" r="2"/>
              <path d="M4 17h4"/><path d="M12 17h8"/><circle cx="10" cy="17" r="2"/>
            </svg>
            {{ tr('property.filters.button') }}
            @if (activeFilterCount() > 0) { <span class="count">{{ activeFilterCount() }}</span> }
          </button>

          <!-- El diferenciador también como filtro: es lo que trae al usuario aquí. -->
          <mat-chip-listbox multiple [attr.aria-label]="tr('property.filters.quick')">
            <mat-chip-option [selected]="filters().onlyScanned"
              (selectionChange)="$event.isUserInput && toggleScanned()">
              {{ tr('property.filters.scanned') }}
            </mat-chip-option>
            @if (auth.isAuthenticated()) {
              <mat-chip-option [selected]="filters().onlyMine"
                (selectionChange)="$event.isUserInput && onMine($event.selected)">
                {{ tr('property.filters.mine') }}
              </mat-chip-option>
            }
          </mat-chip-listbox>
        </div>

        <div class="meta">
          <!-- Región viva presente siempre; solo cambia su texto. -->
          <p class="results" role="status">
            {{ loading() ? tr('common.loading')
              : localizando() ? tr('property.sort.locating')
              : loadError() ? tr('property.list.loadError')
              : tr('property.results', { count: total() }) }}
          </p>
          <mat-form-field class="sort">
            <mat-select [value]="sort()" (selectionChange)="cambiarOrden($event)"
              [aria-label]="tr('property.sort.label')">
              <mat-option value="relevantes">{{ tr('property.sort.relevant') }}</mat-option>
              <!-- La ubicación solo se pide al elegir esta opción, nunca al abrir. -->
              <mat-option value="cerca">{{ tr('property.sort.near') }}</mat-option>
              <mat-option value="recientes">{{ tr('property.sort.recent') }}</mat-option>
              <mat-option value="precio-asc">{{ tr('property.sort.priceAsc') }}</mat-option>
              <mat-option value="precio-desc">{{ tr('property.sort.priceDesc') }}</mat-option>
            </mat-select>
          </mat-form-field>
        </div>
      </div>

      <!-- Escritorio/tableta: panel en línea. Móvil: el mismo contenido en una hoja inferior. -->
      <div class="panel" id="panel-filtros" [hidden]="compact() || !filtersOpen()">
        @if (!compact() && filtersOpen()) { <ng-container [ngTemplateOutlet]="filtrosTpl" /> }
      </div>

      <ng-template #filtrosTpl>
        <div class="fp tools-dense">
          @if (compact()) { <h2 class="fp__h">{{ tr('property.filters.button') }}</h2> }
          <div class="fp__g">
            <span class="fp__lb" id="fp-tipo">{{ tr('property.filters.type') }}</span>
            <mat-chip-listbox multiple aria-labelledby="fp-tipo">
              @for (type of types; track type.value) {
                <mat-chip-option [selected]="filters().types.includes(type.value)"
                  (selectionChange)="$event.isUserInput && toggleType(type.value)">
                  {{ tr(type.labelKey) }}
                </mat-chip-option>
              }
            </mat-chip-listbox>
          </div>
          <div class="fp__g">
            <span class="fp__lb" id="fp-precio">{{ tr('property.filters.price') }}</span>
            <div class="fp__price" role="group" aria-labelledby="fp-precio">
              <mat-form-field>
                <mat-label>{{ tr('property.filters.min') }}</mat-label>
                <input matInput type="number" inputmode="numeric" min="0" step="50"
                  [value]="filters().priceMin ?? ''" (input)="onPrice('min', $any($event.target).value)" />
                <span matTextSuffix>$</span>
              </mat-form-field>
              <span class="fp__dash" aria-hidden="true">—</span>
              <mat-form-field>
                <mat-label>{{ tr('property.filters.max') }}</mat-label>
                <input matInput type="number" inputmode="numeric" min="0" step="50"
                  [value]="filters().priceMax ?? ''" (input)="onPrice('max', $any($event.target).value)" />
                <span matTextSuffix>$</span>
              </mat-form-field>
            </div>
          </div>
          <div class="fp__a">
            <button mat-button type="button" (click)="clearFilters()">{{ tr('property.filters.clear') }}</button>
            @if (compact()) {
              <button mat-flat-button type="button" class="fp__go" (click)="closeFilters()">
                {{ loading() ? tr('common.loading') : tr('property.filters.showResults', { count: total() }) }}
              </button>
            }
          </div>
        </div>
      </ng-template>

      <div class="content" [class.content--split]="!loadError() && showList() && showMap()">
        <!-- Un fallo no es "sin resultados": se explica y se ofrece reintentar.
             El aviso hablado lo da la región role=status de arriba. -->
        @if (loadError()) {
          <div class="err">
            <p class="err__t">{{ tr('property.list.loadError') }}</p>
            <p class="err__s">{{ tr('common.checkConnection') }}</p>
            <button mat-flat-button type="button" (click)="reintentar()">{{ tr('common.retry') }}</button>
          </div>
        } @else {
        @if (showList()) {
          <div class="scroll">
            <app-property-list [layout]="listLayout()" [stretch]="!showMap()" [properties]="properties()"
              [selectedId]="selectedId()" [loading]="loading()" (select)="onSelect($event)" />
            <!-- Las tarjetas llegan de PAGINA en PAGINA. El botón, y no el
                 desplazamiento, carga más: el teclado y el lector llegan al final
                 de la lista, y el pie de página sigue siendo alcanzable. -->
            @if (!loading() && hayMas()) {
              <div class="more">
                <p class="more__n tnum">{{ tr('property.list.shown', { shown: properties().length, total: total() }) }}</p>
                <button mat-stroked-button type="button" (click)="verMas()"
                  [disabled]="cargandoMas()" [disabledInteractive]="true">
                  {{ cargandoMas() ? tr('common.loading') : tr('property.list.more') }}
                </button>
              </div>
            }
          </div>
        }
        @if (showMap()) {
          <div class="mapbox">
            <app-property-map [properties]="pinesMapa()" [center]="center()"
              [selectedId]="selectedId()" (markerSelect)="onSelect($event)" />

            <!-- Solo mapa: el pin tocado se muestra en una tarjeta flotante. -->
            @if (!showList() && selectedProperty(); as p) {
              <div class="preview">
                <button mat-icon-button type="button" class="preview__x" (click)="selectedId.set(null)"
                  [attr.aria-label]="tr('common.close')">
                  <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6 6 18"/></svg>
                </button>
                <app-property-card [property]="p" layout="list" [stretch]="true" />
              </div>
            }
          </div>
        }
        }
      </div>
    </main>
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: flex; flex-direction: column; height: 100dvh; }
    /* La barra inferior de móvil (app-header) es fija: se descuenta su alto. */
    @media (max-width: 759px) {
      :host { height: calc(100dvh - 66px - env(safe-area-inset-bottom, 0px)); }
    }
    .main { flex: 1; min-height: 0; display: flex; flex-direction: column; }
    .notice { margin: var(--s3) var(--gutter) 0; }
    .notice a { margin-left: var(--s1); font-weight: 700; }

    /* — Barra de herramientas: móvil primero — */
    .tools {
      display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2) var(--s3);
      padding: var(--s3) var(--gutter); background: var(--cream); border-bottom: 1px solid var(--line);
    }
    .search { flex: 1 1 0; min-width: 0; }
    .search__i { width: 18px; height: 18px; margin: 0 2px 0 10px; color: var(--ink3); }
    .view { flex: none; --mat-button-toggle-height: 44px; }
    .view .i { width: 17px; height: 17px; vertical-align: -4px; }
    .view__t { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    @media (min-width: 1600px) {
      .view .i { vertical-align: -3px; }
      .view__t { position: static; width: auto; height: auto; overflow: visible; clip: auto; margin-left: 6px; }
    }
    .quick {
      flex: 0 0 calc(100% + 2 * var(--gutter)); min-width: 0; display: flex; align-items: center; gap: var(--s2);
      overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none;
      margin-inline: calc(-1 * var(--gutter)); padding-inline: var(--gutter);
      --mat-chip-container-height: 36px; --mat-button-outlined-container-height: 36px;
    }
    .quick::-webkit-scrollbar { display: none; }
    .quick mat-chip-listbox { flex: none; }
    .fbtn { flex: none; }
    .fbtn .i { width: 16px; height: 16px; margin-right: 6px; vertical-align: -3px; }
    .count {
      display: inline-grid; place-items: center; min-width: 20px; height: 20px; margin-left: 6px;
      padding: 0 6px; border-radius: var(--pill); background: var(--espresso); color: var(--cream);
      font-size: 11px; font-weight: 700;
    }
    .meta { flex: 1 1 100%; display: flex; align-items: center; justify-content: space-between; gap: var(--s3); }
    .results { font-size: var(--fs-micro); font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--ink3); }
    .sort { width: 210px; flex: none; }

    @media (min-width: 760px) {
      .quick { flex: 1 1 auto; margin: 0; padding: 0; }
      .meta { flex: 0 0 auto; margin-left: auto; }
      .view { --mat-button-toggle-height: 40px; }
    }
    @media (min-width: 1024px) {
      .tools { flex-wrap: nowrap; }
      .search { flex: 0 1 380px; order: 1; }
      .quick { order: 2; flex: 0 1 auto; }
      .meta { order: 3; }
      .view { order: 4; }
    }

    /* — Panel de filtros (en línea o dentro de la hoja) — */
    .panel { border-bottom: 1px solid var(--line); background: var(--linen); padding: var(--s4) var(--gutter); }
    .fp { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--s4) var(--s6); }
    .fp__h { font-size: var(--fs-h2); flex-basis: 100%; }
    .fp__g { min-width: 0; }
    .fp__lb { display: block; font-size: var(--fs-micro); font-weight: 700; letter-spacing: 0.2em;
      text-transform: uppercase; color: var(--ink3); margin-bottom: var(--s2); }
    .fp__price { display: flex; align-items: center; gap: var(--s2); }
    .fp__price mat-form-field { width: 140px; min-width: 0; }
    .fp__dash { color: var(--ink3); }
    .fp__a { margin-left: auto; display: flex; gap: var(--s2); }
    @media (max-width: 759px) {
      /* nowrap: en columna con wrap, la línea toma el ancho del hijo más ancho. */
      .fp { flex-direction: column; flex-wrap: nowrap; align-items: stretch; }
      .fp__price mat-form-field { width: auto; flex: 1; }
      .fp__a { margin: var(--s2) 0 0; justify-content: space-between; }
      .fp__go { flex: 1; height: 48px; }
    }

    /* — Contenido — */
    .content { flex: 1; min-height: 0; position: relative; }
    .err {
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--s2);
      height: 100%; padding: var(--s7) var(--gutter); text-align: center;
    }
    .err__t { font-family: var(--serif); font-size: var(--fs-h3); font-weight: 600; }
    .err__s { color: var(--ink2); font-size: var(--fs-sm); margin-bottom: var(--s2); }
    .scroll, .mapbox { height: 100%; }
    .scroll { overflow: auto; overscroll-behavior: contain; }
    .mapbox { position: relative; }
    /* Dividida: bajo 1024px no caben lado a lado, así que el mapa va arriba y
       las tarjetas (compactas) debajo; desde 1024px, tarjetas a la izquierda. */
    .content--split { display: grid; grid-template-rows: minmax(200px, 42%) minmax(0, 1fr); }
    .content--split .mapbox { order: -1; border-bottom: 1px solid var(--line); }
    @media (min-width: 1024px) {
      .content--split { grid-template-rows: none; grid-template-columns: minmax(420px, 1fr) 1.15fr; }
      .content--split .mapbox { order: 0; border-bottom: 0; }
      .content--split .scroll { border-right: 1px solid var(--line); }
    }

    .more { display: grid; justify-items: center; gap: var(--s2); padding: 0 var(--gutter) var(--s6); }
    .more__n { font-size: var(--fs-micro); color: var(--ink3); }

    .preview {
      position: absolute; left: 12px; right: 12px; bottom: 12px; z-index: 3;
      display: grid; justify-items: end; gap: var(--s2);
      animation: pv-in var(--dur) var(--ease-out);
    }
    .preview app-property-card { width: 100%; box-shadow: var(--shadow-lg); border-radius: var(--r); }
    .preview__x { background: var(--card); box-shadow: var(--shadow); }
    @media (min-width: 760px) { .preview { left: auto; right: 24px; bottom: 24px; width: 400px; } }
    @keyframes pv-in { from { opacity: 0; transform: translateY(12px); } }
  `],
})
export class QuebecCityComponent implements OnInit, OnDestroy {
  readonly auth = inject(AuthService);
  private readonly svc = inject(PropertyService);
  private readonly sheet = inject(MatBottomSheet);
  private readonly i18n = inject(TranslocoService);
  private readonly vcr = inject(ViewContainerRef);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly types = PROPERTY_TYPES;

  /** ?vista= de la URL (withComponentInputBinding). */
  readonly vista = input<string>();
  readonly mode = computed<ViewMode>(() => {
    const v = this.vista() as ViewMode;
    return VISTAS.includes(v) ? v : 'tarjetas';
  });
  /** ≥1024px: la vista dividida pone tarjetas y mapa lado a lado. */
  readonly wide = signal(false);
  /** ≥1600px: el selector de vista lleva texto además del icono. */
  readonly withLabels = signal(false);
  /** ≤759px (la de la barra inferior): los filtros van en una hoja inferior. */
  readonly compact = signal(false);
  readonly filtersOpen = signal(false);
  /**
   * Filtros y orden salen de la URL y vuelven a ella (ver sincronizarUrl): así
   * "atrás" desde una ficha los recupera, y una búsqueda se puede compartir.
   * Se leen de la instantánea al crear el componente, antes de la primera carga.
   */
  readonly filters = signal<PropertyFilters>(this.filtrosDeUrl());
  /** Las tarjetas cargadas: las páginas pedidas hasta ahora, en orden. */
  readonly properties = signal<PropertyCard[]>([]);
  /** Cuántas cumplen los filtros (no solo las cargadas). */
  readonly total = signal(0);
  readonly hayMas = computed(() => this.properties().length < this.total());
  readonly cargandoMas = signal(false);
  /**
   * Pines del mapa: todas las que cumplen los filtros, sin fotos (consulta
   * ligera), no solo la página cargada. Null mientras no hay, o si fallaron: el
   * mapa enseña entonces las tarjetas cargadas.
   */
  readonly pines = signal<PropertyCard[] | null>(null);
  readonly pinesMapa = computed(() => this.pines() ?? this.properties());
  /** Vista solo mapa: la tarjeta completa de un pin que no está entre las cargadas. */
  private readonly previa = signal<PropertyCard | null>(null);
  readonly loading = signal(false);
  /** La última búsqueda falló: se dice, en vez de enseñar "0 resultados". */
  readonly loadError = signal(false);
  readonly selectedId = signal<string | null>(null);
  readonly center = signal<{ lat: number; lng: number }>(DEFAULT_MAP_CENTER);
  /** True cuando la geolocalización del usuario tuvo éxito (define "relevantes"). */
  readonly userLocated = signal(false);
  /** Esperando la posición tras elegir «Près de moi». */
  readonly localizando = signal(false);
  private readonly snack = inject(MatSnackBar);

  private readonly filtrosTpl = viewChild<TemplateRef<unknown>>('filtrosTpl');
  private sheetRef?: MatBottomSheetRef;

  /**
   * Orden del listado. Lo aplica la base (buscar_propiedades): con páginas, el
   * navegador solo vería las cargadas.
   */
  readonly sort = signal<SortMode>(this.ordenDeUrl());

  /**
   * La tarjeta del pin elegido: de las cargadas, la pedida aparte (solo mapa)
   * o, mientras llega, la del pin, que no trae fotos.
   */
  readonly selectedProperty = computed(() => {
    const id = this.selectedId();
    if (!id) return null;
    const previa = this.previa();
    return (
      this.properties().find((p) => p.id === id) ??
      (previa?.id === id ? previa : null) ??
      this.pines()?.find((p) => p.id === id) ??
      null
    );
  });

  readonly showList = computed(() => this.mode() !== 'mapa');
  readonly showMap = computed(() => this.mode() !== 'tarjetas');
  /** Dividida y apilada (bajo 1024px): tarjetas compactas, para que quepa más de una. */
  readonly listLayout = computed(() => (this.mode() === 'dividida' && !this.wide() ? 'list' : 'grid'));

  readonly activeFilterCount = computed(() => {
    const f = this.filters();
    return f.types.length + (f.priceMin != null ? 1 : 0) + (f.priceMax != null ? 1 : 0);
  });

  /** Al pasar a una vista con mapa, sus pines (si los filtros cambiaron sin mapa). */
  private readonly pinesAlMostrarMapa = effect(() => {
    if (this.showMap()) void this.cargarPines();
  });

  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private mqWide: MediaQueryList | undefined;
  private mqLabels: MediaQueryList | undefined;
  private mqCompact: MediaQueryList | undefined;
  private onWide = (e: MediaQueryListEvent) => this.wide.set(e.matches);
  private onLabels = (e: MediaQueryListEvent) => this.withLabels.set(e.matches);
  private onCompact = (e: MediaQueryListEvent) => {
    this.compact.set(e.matches);
    // La hoja solo existe en móvil: al ensanchar la ventana se cierra.
    if (!e.matches) this.closeFilters();
  };

  /**
   * Escribe filtros y orden en la URL, sin entrada de historial (como la vista).
   * Parámetros: q, tipo (lista con comas), min, max, medidas=1, mias=1, orden.
   * Cambiar solo los parámetros de consulta no vuelve a pasar los guards.
   */
  private readonly sincronizarUrl = effect(() => {
    const f = this.filters();
    const orden = this.sort();
    const params: Record<string, string | null> = {
      q: f.text.trim() || null,
      tipo: f.types.length ? f.types.join(',') : null,
      min: f.priceMin != null ? String(f.priceMin) : null,
      max: f.priceMax != null ? String(f.priceMax) : null,
      medidas: f.onlyScanned ? '1' : null,
      mias: f.onlyMine ? '1' : null,
      orden: orden !== 'relevantes' ? orden : null,
    };
    const actual = this.route.snapshot.queryParamMap;
    if (Object.entries(params).every(([k, v]) => actual.get(k) === v)) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  private filtrosDeUrl(): PropertyFilters {
    const q = this.route.snapshot.queryParamMap;
    return {
      text: q.get('q') ?? '',
      types: (q.get('tipo') ?? '')
        .split(',')
        .filter((t): t is PropertyType => VALORES_TIPO.includes(t as PropertyType)),
      priceMin: numeroDeUrl(q.get('min')),
      priceMax: numeroDeUrl(q.get('max')),
      // "Mis propiedades" solo tiene sentido con sesión (el chip ni se muestra sin ella).
      onlyMine: q.get('mias') === '1' && this.auth.isAuthenticated(),
      onlyScanned: q.get('medidas') === '1',
    };
  }

  private ordenDeUrl(): SortMode {
    const o = this.route.snapshot.queryParamMap.get('orden') as SortMode;
    return ORDENES.includes(o) ? o : 'relevantes';
  }

  ngOnInit(): void {
    void this.load();
    void this.localizarSiPermitido();
    // El mapa solo se instancia en las vistas que lo muestran (@if): nunca se
    // crea un MapLibre para ocultarlo con display:none.
    this.mqWide = window.matchMedia('(min-width: 1024px)');
    this.mqLabels = window.matchMedia('(min-width: 1600px)');
    this.mqCompact = window.matchMedia('(max-width: 759px)');
    this.wide.set(this.mqWide.matches);
    this.withLabels.set(this.mqLabels.matches);
    this.compact.set(this.mqCompact.matches);
    this.mqWide.addEventListener('change', this.onWide);
    this.mqLabels.addEventListener('change', this.onLabels);
    this.mqCompact.addEventListener('change', this.onCompact);
  }

  ngOnDestroy(): void {
    this.mqWide?.removeEventListener('change', this.onWide);
    this.mqLabels?.removeEventListener('change', this.onLabels);
    this.mqCompact?.removeEventListener('change', this.onCompact);
    this.closeFilters();
    clearTimeout(this.timer);
  }

  // --- Panel / hoja de filtros ---
  openFilters(): void {
    if (!this.compact()) {
      this.filtersOpen.update((v) => !v);
      return;
    }
    const tpl = this.filtrosTpl();
    if (!tpl) return;
    this.sheetRef = this.sheet.open(tpl, {
      panelClass: 'sheet',
      // Texto efímero (no se guarda en un signal), así que traducirlo aquí no lo congela.
      ariaLabel: this.i18n.translate('property.filters.button'),
      autoFocus: 'first-heading',
      viewContainerRef: this.vcr,
    });
    this.sheetRef.afterDismissed().subscribe(() => (this.sheetRef = undefined));
  }

  closeFilters(): void {
    this.sheetRef?.dismiss();
  }

  // --- Cambios de filtro ---
  toggleScanned(): void {
    this.filters.update((f) => ({ ...f, onlyScanned: !f.onlyScanned }));
    void this.load();
  }
  onText(text: string): void {
    this.filters.update((f) => ({ ...f, text }));
    this.schedule();
  }
  onMine(onlyMine: boolean): void {
    this.filters.update((f) => ({ ...f, onlyMine }));
    void this.load();
  }
  toggleType(type: PropertyType): void {
    this.filters.update((f) => ({
      ...f,
      types: f.types.includes(type) ? f.types.filter((t) => t !== type) : [...f.types, type],
    }));
    void this.load();
  }
  onPrice(which: 'min' | 'max', raw: string): void {
    const value = raw === '' ? null : Number(raw);
    this.filters.update((f) => ({ ...f, [which === 'min' ? 'priceMin' : 'priceMax']: value }));
    this.schedule();
  }
  clearFilters(): void {
    this.filters.set({ ...EMPTY_FILTERS });
    void this.load();
  }

  /**
   * Cambia la vista en la URL sin crear entrada de historial: "atrás" sale de
   * la pantalla en vez de recorrer cada cambio de vista.
   */
  setMode(mode: ViewMode): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { vista: mode === 'tarjetas' ? null : mode },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onSelect(id: string): void {
    this.selectedId.set(id);
    if (!this.showList() && !this.properties().some((p) => p.id === id)) void this.cargarPrevia(id);
  }

  private async cargarPrevia(id: string): Promise<void> {
    try {
      const p = await this.svc.tarjeta(id);
      if (this.selectedId() === id) this.previa.set(p);
    } catch {
      // Sin ella queda la tarjeta del pin, sin fotos.
    }
  }

  // --- Datos ---
  private schedule(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.load(), 300);
  }

  /** Reintento tras un fallo de carga. */
  reintentar(): void {
    void this.load();
  }

  /**
   * Cada búsqueda lleva un número: si llega la respuesta de una anterior (más
   * lenta) después de la última, se descarta en vez de pisar los resultados.
   * «Voir plus» también lo comprueba: una página de la búsqueda anterior no se
   * añade a la nueva.
   */
  private peticion = 0;

  /** Lo que se pide a la base: «relevantes» es la cercanía si ya se sabe dónde está el usuario. */
  private consulta(): Pick<OpcionesBusqueda, 'orden' | 'cerca'> {
    const s = this.sort();
    if (s === 'recientes' || s === 'precio-asc' || s === 'precio-desc') return { orden: s };
    return this.userLocated() ? { orden: 'cerca', cerca: this.center() } : { orden: 'recientes' };
  }

  /** Primera página de la búsqueda actual (filtros u orden nuevos). */
  private async load(): Promise<void> {
    const n = ++this.peticion;
    this.loading.set(true);
    this.cargandoMas.set(false);
    if (this.showMap()) void this.cargarPines();
    // El aviso de error sigue hasta que una búsqueda salga bien: así «Réessayer»
    // no desaparece bajo el foco mientras se reintenta.
    try {
      const r = await this.svc.buscar(this.filters(), { ...this.consulta(), cantidad: PAGINA });
      if (n !== this.peticion) return;
      this.properties.set(r.propiedades);
      this.total.set(r.total);
      this.loadError.set(false);
    } catch {
      if (n !== this.peticion) return;
      this.properties.set([]);
      this.total.set(0);
      this.loadError.set(true);
    } finally {
      if (n === this.peticion) this.loading.set(false);
    }
  }

  /**
   * Siguiente página, detrás de las cargadas. El foco pasa a la primera tarjeta
   * nueva, para seguir leyendo desde ahí; el botón está desactivado sin perder
   * el foco mientras tanto (disabledInteractive).
   */
  async verMas(): Promise<void> {
    if (this.cargandoMas()) return;
    const n = this.peticion;
    this.cargandoMas.set(true);
    try {
      const r = await this.svc.buscar(this.filters(), {
        ...this.consulta(),
        desde: this.properties().length,
        cantidad: PAGINA,
      });
      if (n !== this.peticion) return;
      // Si entretanto se publicó un anuncio, la página se desplaza: sin duplicados.
      const cargadas = new Set(this.properties().map((p) => p.id));
      const nuevas = r.propiedades.filter((p) => !cargadas.has(p.id));
      this.properties.update((rows) => [...rows, ...nuevas]);
      this.total.set(r.total);
      if (nuevas.length) this.enfocarTarjeta(nuevas[0].id);
    } catch {
      if (n !== this.peticion) return;
      this.snack.open(this.i18n.translate('property.list.moreError'), this.i18n.translate('common.close'), {
        panelClass: 'snack--error',
        politeness: 'assertive',
        duration: 8000,
      });
    } finally {
      if (n === this.peticion) this.cargandoMas.set(false);
    }
  }

  private enfocarTarjeta(id: string): void {
    afterNextRender(
      () => {
        const tarjeta = (this.host.nativeElement as HTMLElement).querySelector(`[data-id="${id}"]`);
        tarjeta?.querySelector<HTMLElement>('a[href]')?.focus();
      },
      { injector: this.injector },
    );
  }

  /**
   * Pines del mapa: una consulta aparte, sin fotos ni piezas, con todas las que
   * cumplen los filtros. El orden no les afecta, así que solo se piden de nuevo
   * cuando cambian los filtros.
   */
  private peticionPines = 0;
  private pinesDe: string | null = null;

  private async cargarPines(): Promise<void> {
    const filtros = this.filters();
    const clave = JSON.stringify(filtros);
    if (clave === this.pinesDe) return;
    this.pinesDe = clave;
    const n = ++this.peticionPines;
    try {
      const r = await this.svc.buscar(filtros, { medios: false });
      if (n === this.peticionPines) this.pines.set(r.propiedades);
    } catch {
      if (n !== this.peticionPines) return;
      this.pines.set(null);
      this.pinesDe = null;
    }
  }

  /**
   * Al abrir no se pide la ubicación: solo se usa si el navegador ya la tiene
   * permitida. Si la URL trae orden=cerca sin ese permiso, se vuelve a
   * «relevantes» (pedirla aquí sería pedirla al abrir).
   */
  private async localizarSiPermitido(): Promise<void> {
    const estado = await navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => p.state)
      .catch(() => 'prompt' as const);
    if (estado === 'granted') {
      const ok = await this.localizar().then(() => true, () => false);
      // «relevantes» y «cerca» pasan a ordenarse por distancia.
      if (ok && (this.sort() === 'relevantes' || this.sort() === 'cerca')) void this.load();
    } else if (this.sort() === 'cerca') {
      this.sort.set('relevantes');
    }
  }

  /** «Près de moi»: el usuario lo pide, así que aquí sí se pregunta. */
  async cambiarOrden(ev: MatSelectChange): Promise<void> {
    const orden = ev.value as SortMode;
    if (orden !== 'cerca' || this.userLocated()) {
      this.sort.set(orden);
      void this.load();
      return;
    }
    const anterior = this.sort();
    this.localizando.set(true);
    try {
      await this.localizar();
      this.sort.set('cerca');
      void this.load();
    } catch (e) {
      // El select ya enseña «Près de moi»: vuelve al orden que sigue vigente.
      ev.source.value = anterior;
      const denegada = (e as GeolocationPositionError | undefined)?.code === 1;
      this.snack.open(
        this.i18n.translate(denegada ? 'property.sort.nearDenied' : 'property.sort.nearError'),
        this.i18n.translate('common.close'),
        { panelClass: 'snack--error', politeness: 'assertive', duration: 8000 },
      );
    } finally {
      this.localizando.set(false);
    }
  }

  private localizar(): Promise<void> {
    return new Promise((ok, ko) => {
      if (!navigator.geolocation) return ko(undefined);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          this.center.set({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          this.userLocated.set(true);
          ok();
        },
        ko,
        { enableHighAccuracy: false, timeout: 10000 },
      );
    });
  }

}
