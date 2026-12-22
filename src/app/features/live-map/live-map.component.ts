import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewEncapsulation,
  effect,
  inject,
  input,
  output,
  untracked,
  viewChild,
  ChangeDetectionStrategy
} from '@angular/core';
import maplibregl from 'maplibre-gl';
import { PropertyCard } from '../properties/property.service';
import { isScanned } from '../properties/shared/property-media';
import { buildAddress, formatCAD } from '../../core/util/format';
import { cargarHojaMaplibre } from '../../core/util/maplibre-css';
import { prefiereMenosMovimiento } from '../../core/util/motion';
import { Fase, Sol, faseDe, posicionSol } from './reloj';

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

export interface Relleno { top: number; right: number; bottom: number; left: number }
export interface Punto { lat: number; lng: number }

/** Lee un token de styles.scss: el mapa se viste con la misma carta que la app. */
function token(nombre: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();
}

/**
 * Mapa de la carte vivante: MapLibre inclinado, con los edificios en 3D, el
 * cielo y una luz que sigue al sol de Montréal. Es la contrapartida, sobre un
 * mapa real, del pueblo en Three.js de la referencia.
 *
 * Como property-map, es la parte imperativa: los pines viven en un Map y los
 * re-pintan effect()s. La página lo maneja por métodos (volarA, verTodo…), que
 * son los gestos de cámara de la referencia.
 */
/** Sol representativo de cada fase cuando la luz se fuerza a mano. */
const SOL_FIJO: Record<Fase, { acimut: number; polar: number }> = {
  dia: { acimut: 195, polar: 50 },
  dorada: { acimut: 240, polar: 84 },
  noche: { acimut: 200, polar: 80 },
};

@Component({
  selector: 'app-live-map',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  template: `<div #map class="lv-map"></div>`,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    app-live-map { display: block; position: absolute; inset: 0; background: var(--linen); }
    .lv-map { position: absolute; inset: 0; }

    /* Tinte de la hora: encima del lienzo y debajo de los pines. */
    .lv-tinte {
      position: absolute; inset: 0; pointer-events: none; mix-blend-mode: multiply;
      opacity: 0; transition: opacity var(--dur-slow) ease, background-color var(--dur-slow) ease;
    }
    app-live-map.fase-dorada .lv-tinte { background: var(--bronze-l); opacity: 0.2; }
    app-live-map.fase-noche .lv-tinte { background: var(--espresso-2); opacity: 0.42; }

    /* Pin de gota con el precio encima. MapLibre mueve el botón con transform:
       el botón no lleva transform propio, todo va en sus hijos. */
    .lv-pin {
      display: flex; flex-direction: column; align-items: center;
      padding: 0; border: 0; background: none; cursor: pointer; font: inherit; color: inherit;
    }
    .lv-pin__nm {
      margin-bottom: 4px; padding: 2px 9px; border-radius: var(--pill);
      background: color-mix(in srgb, var(--cream) 86%, transparent);
      backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
      box-shadow: 0 1px 6px rgb(60 40 20 / 0.12);
      font-family: var(--serif); font-size: 15.5px; font-weight: 600; line-height: 1.25;
      color: var(--ink); white-space: nowrap;
      font-variant-numeric: lining-nums tabular-nums;
      transition: opacity var(--dur) ease, background-color var(--dur-fast) ease, color var(--dur-fast) ease;
    }
    .lv-pin__drop {
      width: 30px; height: 40px; display: block; transform-origin: 50% 100%;
      transition: transform var(--dur) var(--ease-out);
    }
    .lv-pin__drop path { fill: var(--card); stroke: var(--espresso); stroke-width: 1.5; }
    .lv-pin__drop circle { fill: var(--bronze); }
    /* Escaneada en 3D: el centro en pizarra, el color de lo verificado. */
    .lv-pin--3d .lv-pin__drop circle { fill: var(--slate); }
    .lv-pin--sel { z-index: 2; }
    .lv-pin--sel .lv-pin__nm { background: var(--espresso); color: var(--cream); }
    .lv-pin--sel .lv-pin__drop { transform: translateY(-3px) scale(1.12); }
    .lv-pin--sel .lv-pin__drop path { fill: var(--espresso); }
    .lv-pin:active .lv-pin__drop { transform: scale(0.94); }
    .lv-pin:focus-visible { outline: none; }
    .lv-pin:focus-visible .lv-pin__nm { outline: 2px solid var(--bronze); outline-offset: 2px; }
    /* De lejos solo las gotas: las etiquetas se pisarían. */
    app-live-map.lejos .lv-pin:not(.lv-pin--sel) .lv-pin__nm { opacity: 0; }
    @media (hover: hover) and (pointer: fine) {
      .lv-pin:hover .lv-pin__drop { transform: translateY(-3px) scale(1.12); }
      app-live-map.lejos .lv-pin:hover .lv-pin__nm { opacity: 1; }
    }

    /* La atribución (obligatoria por la licencia de OSM) queda encima de los
       controles de la página; en móvil, bajo el reloj, lejos de la tira. */
    app-live-map .maplibregl-ctrl-bottom-right { bottom: 64px; right: 8px; }
    app-live-map .maplibregl-ctrl-attrib.maplibregl-compact { background: var(--scrim); }
    @media (max-width: 759px) {
      app-live-map .maplibregl-ctrl-bottom-right { bottom: auto; top: 66px; }
    }
  `],
})
export class LiveMapComponent implements AfterViewInit, OnDestroy {
  readonly properties = input<PropertyCard[]>([]);
  readonly selectedId = input<string | null>(null);
  readonly minuto = input.required<number>();
  readonly sol = input.required<Sol>();
  readonly fase = input.required<Fase>();
  /** Lo que tapan las piezas flotantes: el centro "útil" del mapa. */
  readonly relleno = input<Relleno>({ top: 0, right: 0, bottom: 0, left: 0 });
  readonly inicio = input<Punto>({ lat: 45.5019, lng: -73.5674 });
  /** Nombre accesible del lienzo (MapLibre lo hace enfocable). */
  readonly etiqueta = input('');

  readonly markerSelect = output<string>();
  readonly listo = output<void>();
  /** El usuario movió el mapa (arrastre, rueda, pellizco): la visita guiada se detiene. */
  readonly interaccion = output<void>();

  private readonly mapEl = viewChild.required<ElementRef<HTMLDivElement>>('map');
  /** El propio app-live-map: lleva las clases de fase y de distancia. */
  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private map?: maplibregl.Map;
  private readonly markers = new Map<string, maplibregl.Marker>();
  private ready = false;
  private destroyed = false;
  private resizeObs?: ResizeObserver;

  constructor() {
    effect(() => {
      const props = this.properties();
      if (this.ready) this.renderMarkers(props);
    });
    effect(() => this.highlight(this.selectedId()));
    effect(() => {
      const min = this.minuto();
      const sol = this.sol();
      const fase = this.fase();
      if (this.ready) this.iluminar(min, sol, fase);
      this.hostEl.classList.toggle('fase-dorada', fase === 'dorada');
      this.hostEl.classList.toggle('fase-noche', fase === 'noche');
    });
    // El relleno cambia al abrir o cerrar piezas flotantes. Los vuelos ya llevan
    // el suyo (lo pasa la página): aquí solo se ajusta con el mapa quieto, o
    // un easeTo cortaría el vuelo en curso.
    effect(() => {
      this.relleno();
      if (this.ready) this.ajustarRelleno();
    });
    effect(() => {
      const label = this.etiqueta();
      this.map?.getCanvas().setAttribute('aria-label', label);
    });
  }

  async ngAfterViewInit(): Promise<void> {
    await cargarHojaMaplibre();
    if (this.destroyed) return;

    const c = this.inicio();
    const container = this.mapEl().nativeElement;
    const map = (this.map = new maplibregl.Map({
      container,
      style: MAP_STYLE,
      center: [c.lng, c.lat],
      zoom: 11,
      pitch: 45,
      bearing: -12,
      maxPitch: 70,
      attributionControl: { compact: true },
    }));
    map.getCanvas().setAttribute('aria-label', untracked(this.etiqueta));

    const tinte = document.createElement('div');
    tinte.className = 'lv-tinte';
    map.getCanvasContainer().appendChild(tinte);

    map.on('style.load', () => this.vestir());
    map.on('load', () => {
      this.ready = true;
      map.setPadding(untracked(this.relleno));
      this.iluminar(untracked(this.minuto), untracked(this.sol), untracked(this.fase));
      this.renderMarkers(untracked(this.properties));
      this.listo.emit();
    });
    map.on('zoom', () => this.hostEl.classList.toggle('lejos', map.getZoom() < 11.5));
    // Solo los gestos del usuario traen originalEvent; los vuelos de la visita no.
    map.on('movestart', (e) => {
      if ((e as { originalEvent?: Event }).originalEvent) this.interaccion.emit();
    });

    this.resizeObs = new ResizeObserver(() => map.resize());
    this.resizeObs.observe(container);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.resizeObs?.disconnect();
    this.markers.forEach((m) => m.remove());
    this.markers.clear();
    this.map?.remove();
  }

  // --- Gestos de cámara (los usa la página) ---
  // Cada uno recibe el relleno FINAL: la página lo conoce en el mismo clic que
  // abre o cierra una pieza, antes de que el input llegue hasta aquí.

  volarA(
    p: Punto,
    relleno: Relleno,
    opts: { zoom?: number; pitch?: number; bearing?: number; duration?: number } = {},
  ): void {
    this.map?.flyTo({
      center: [p.lng, p.lat],
      zoom: opts.zoom ?? 16.2,
      pitch: opts.pitch ?? 60,
      bearing: opts.bearing ?? this.map.getBearing(),
      duration: opts.duration ?? 1800,
      curve: 1.5,
      padding: relleno,
    });
  }

  /** Encuadra todos los pines (o el inicio si no hay ninguno). */
  verTodo(puntos: Punto[], relleno: Relleno, duracion = 1600): void {
    const map = this.map;
    if (!map) return;
    const vista = { pitch: 45, bearing: -12, duration: duracion, padding: relleno };
    if (!puntos.length) {
      const c = this.inicio();
      map.flyTo({ ...vista, center: [c.lng, c.lat], zoom: 11 });
      return;
    }
    const b = new maplibregl.LngLatBounds();
    puntos.forEach((p) => b.extend([p.lng, p.lat]));
    // cameraForBounds suma el relleno actual del mapa al que se le pasa. Se le
    // da la diferencia, repartida a partes iguales para no desplazar el centro:
    // así el zoom encaja en el hueco final y el vuelo lleva ese relleno.
    const g = map.getPadding();
    const e = { top: g.top ?? 0, right: g.right ?? 0, bottom: g.bottom ?? 0, left: g.left ?? 0 };
    const h = 60 + (relleno.left + relleno.right - e.left - e.right) / 2;
    const v = 60 + (relleno.top + relleno.bottom - e.top - e.bottom) / 2;
    const cam = map.cameraForBounds(b, { padding: { top: v, bottom: v, left: h, right: h }, maxZoom: 14.5, bearing: -12 });
    if (cam) map.flyTo({ ...cam, ...vista });
  }

  zoom(delta: number): void {
    this.map?.zoomTo(this.map.getZoom() + delta, { duration: 300 });
  }

  girar(grados: number): void {
    this.map?.rotateTo(this.map.getBearing() + grados, { duration: 500 });
  }

  /** Giro lento alrededor del punto actual (visita guiada). */
  orbitar(grados: number, ms: number): void {
    if (prefiereMenosMovimiento()) return;
    this.map?.easeTo({ bearing: this.map.getBearing() + grados, duration: ms, easing: (t) => t });
  }

  parar(): void {
    this.map?.stop();
  }

  private ajustarRelleno(): void {
    const map = this.map;
    if (!map) return;
    if (map.isMoving()) {
      map.once('moveend', () => this.ajustarRelleno());
      return;
    }
    const r = untracked(this.relleno);
    const p = map.getPadding();
    if (p.top === r.top && p.right === r.right && p.bottom === r.bottom && p.left === r.left) return;
    map.easeTo({ padding: r, duration: prefiereMenosMovimiento() ? 0 : 400 });
  }

  // --- Vestido, luz y pines ---

  /** Viste el estilo liberty con la carta Lin & Bronze (solo colores; la geometría no cambia). */
  private vestir(): void {
    const map = this.map;
    if (!map) return;
    const c = {
      linen: token('--linen'), linen2: token('--linen2'), sand: token('--sand'), sand2: token('--sand2'),
      card: token('--card'), cream: token('--cream'), olive: token('--olive-soft'), ink2: token('--ink2'),
    };
    const pintar = (id: string, prop: string, valor: unknown) => {
      try { map.setPaintProperty(id, prop, valor); } catch { /* capa sin esa propiedad */ }
    };
    for (const l of map.getStyle().layers ?? []) {
      const id = l.id;
      switch (l.type) {
        case 'background':
          pintar(id, 'background-color', c.linen);
          break;
        case 'fill':
          if (id === 'water') pintar(id, 'fill-opacity', 0.55);
          else if (/park|grass|wood|pitch|track|cemetery/.test(id)) pintar(id, 'fill-color', c.olive);
          else if (/residential|hospital|school|aeroway/.test(id)) pintar(id, 'fill-color', c.linen2);
          else if (id === 'building') pintar(id, 'fill-color', c.sand);
          break;
        case 'fill-extrusion':
          pintar(id, 'fill-extrusion-color', c.card);
          pintar(id, 'fill-extrusion-opacity', 0.9);
          break;
        case 'line':
          if (/waterway/.test(id)) pintar(id, 'line-opacity', 0.6);
          else if (/rail/.test(id)) break;
          else if (/casing/.test(id)) pintar(id, 'line-color', c.sand2);
          else if (/motorway|trunk|primary|secondary|tertiary|link/.test(id)) pintar(id, 'line-color', c.card);
          else if (id === 'park_outline') pintar(id, 'line-color', c.olive);
          break;
        case 'symbol':
          if (l.layout && 'text-field' in l.layout) {
            pintar(id, 'text-color', c.ink2);
            pintar(id, 'text-halo-color', c.cream);
          }
          break;
      }
    }
  }

  /** Luz de las extrusiones y color del cielo según la hora. */
  private iluminar(min: number, sol: Sol, fase: Fase): void {
    const map = this.map;
    if (!map) return;
    // Con la luz forzada (p. ej. «día» de noche) la posición real del sol no
    // corresponde: se usa una representativa de esa fase. El ángulo real se
    // suaviza, porque el sol bajo de invierno dejaría los techos grises.
    const { acimut, polar } = faseDe(min, sol) === fase
      ? posicionSol(min, sol)
      : SOL_FIJO[fase];
    const color = fase === 'dia' ? token('--cream') : fase === 'dorada' ? token('--bronze-l') : token('--sand2');
    map.setLight({
      anchor: 'map',
      position: [1.5, acimut, fase === 'noche' ? polar : 25 + polar * 0.45],
      color,
      intensity: fase === 'noche' ? 0.3 : fase === 'dorada' ? 0.42 : 0.5,
    });
    const cielo = fase === 'noche' ? token('--walnut') : fase === 'dorada' ? token('--sand') : token('--linen2');
    map.setSky({
      'sky-color': cielo,
      'horizon-color': fase === 'noche' ? token('--oak') : token('--cream'),
      'fog-color': token('--linen'),
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.5,
      'fog-ground-blend': 0.6,
    });
  }

  private renderMarkers(props: PropertyCard[]): void {
    const map = this.map;
    if (!map) return;
    this.markers.forEach((m) => m.remove());
    this.markers.clear();

    for (const p of props) {
      if (p.latitude == null || p.longitude == null) continue;
      const price = formatCAD(p.price);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = isScanned(p) ? 'lv-pin lv-pin--3d' : 'lv-pin';
      el.setAttribute('aria-label', `${price} · ${buildAddress(p)}`);
      el.innerHTML =
        `<span class="lv-pin__nm"></span>` +
        `<svg class="lv-pin__drop" viewBox="0 0 34 46" aria-hidden="true">` +
        `<path d="M17 44.5S3.5 28.5 3.5 17a13.5 13.5 0 1 1 27 0c0 11.5-13.5 27.5-13.5 27.5z"/>` +
        `<circle cx="17" cy="17" r="5.5"/></svg>`;
      (el.firstElementChild as HTMLElement).textContent = price;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.markerSelect.emit(p.id);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([p.longitude, p.latitude])
        .addTo(map);
      this.markers.set(p.id, marker);
    }
    this.highlight(untracked(this.selectedId));
  }

  private highlight(id: string | null): void {
    this.markers.forEach((m, key) => m.getElement().classList.toggle('lv-pin--sel', key === id));
  }
}
