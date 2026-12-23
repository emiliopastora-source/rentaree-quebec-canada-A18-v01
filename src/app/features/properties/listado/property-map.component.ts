import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewEncapsulation,
  effect,
  input,
  output,
  viewChild,
  ChangeDetectionStrategy
} from '@angular/core';
import maplibregl from 'maplibre-gl';
import { PropertyCard } from '../property.service';
import { DEFAULT_MAP_CENTER } from '../../../core/config/constants';
import { buildAddress, formatCAD } from '../../../core/util/format';
import { cargarHojaMaplibre } from '../../../core/util/maplibre-css';

// Estilo vectorial gratuito y sin API key (color completo: agua, parques,
// vías por tipo y edificios en 3D al acercar).
// Alternativa de producción: MapTiler con tu propia key.
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

@Component({
  selector: 'app-property-map',
  standalone: true,
  // Sin encapsulación: hay que vestir el DOM que crea MapLibre (pins, controles).
  encapsulation: ViewEncapsulation.None,
  template: `<div #map class="pm-map"></div>`,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    app-property-map { display: block; position: relative; height: 100%; background: var(--linen); }
    .pm-map { position: absolute; inset: 0; }

    /* MapLibre coloca el marcador con transform sobre el propio botón, así que
       el botón no lleva estilo visual ni transform: todo va en el span. */
    .pm-pin {
      padding: 0; border: 0; background: none; cursor: pointer;
      font: inherit; color: inherit;
    }
    .pm-pin::after { content: ''; position: absolute; inset: -9px -4px; }
    .pm-pin--sel { z-index: 2; }
    .pm-pin__b {
      display: block; padding: 6px 11px; border-radius: var(--pill);
      background: var(--card); color: var(--ink);
      border: 1px solid var(--line2);
      font-family: var(--font); font-size: 12px; font-weight: 700; line-height: 1;
      font-variant-numeric: lining-nums tabular-nums; white-space: nowrap;
      box-shadow: 0 2px 10px rgb(60 40 20 / 0.16);
      transition:
        transform var(--dur-press) var(--ease-out),
        background-color var(--dur-fast) ease,
        color var(--dur-fast) ease,
        border-color var(--dur-fast) ease;
    }
    .pm-pin:active .pm-pin__b { transform: scale(0.95); }
    .pm-pin--sel .pm-pin__b { background: var(--espresso); border-color: var(--espresso); color: var(--cream); }
    .pm-pin:focus-visible { outline: none; }
    .pm-pin:focus-visible .pm-pin__b { outline: 2px solid var(--bronze); outline-offset: 2px; }
    @media (hover: hover) and (pointer: fine) {
      .pm-pin:hover .pm-pin__b { border-color: var(--sand2); }
      .pm-pin--sel:hover .pm-pin__b { border-color: var(--espresso); }
    }

    /* Controles de MapLibre con la carta de la app. */
    app-property-map .maplibregl-ctrl-group {
      background: var(--card); border-radius: var(--r-sm);
      box-shadow: var(--shadow); border: 1px solid var(--line);
    }
    app-property-map .maplibregl-ctrl-group button + button { border-top-color: var(--line); }
    @media (pointer: coarse) {
      app-property-map .maplibregl-ctrl-group button { width: 44px; height: 44px; }
    }
  `],
})
export class PropertyMapComponent implements AfterViewInit, OnDestroy {
  readonly properties = input<PropertyCard[]>([]);
  readonly center = input<{ lat: number; lng: number }>(DEFAULT_MAP_CENTER);
  readonly selectedId = input<string | null>(null);
  /** Añade el control de pantalla completa de MapLibre. */
  readonly fullscreen = input<boolean>(false);
  readonly markerSelect = output<string>();

  private readonly mapEl = viewChild.required<ElementRef<HTMLDivElement>>('map');

  private map?: maplibregl.Map;
  private readonly markers = new Map<string, maplibregl.Marker>();
  private ready = false;
  /** Redibuja el mapa cuando su contenedor cambia de tamaño (p. ej. al ampliar). */
  private resizeObs?: ResizeObserver;
  /** Si se sale de la pantalla mientras llega la hoja, el mapa ya no se crea. */
  private destroyed = false;

  constructor() {
    effect(() => {
      const props = this.properties();
      if (this.ready) this.renderMarkers(props);
    });
    effect(() => {
      const id = this.selectedId();
      this.highlight(id);
      if (this.ready && id) this.focus(id);
    });
  }

  async ngAfterViewInit(): Promise<void> {
    // Antes de crear el mapa: MapLibre mide su contenedor y avisa en consola
    // si al arrancar no encuentra su CSS.
    await cargarHojaMaplibre();
    if (this.destroyed) return;
    const c = this.center();
    const container = this.mapEl().nativeElement;
    this.map = new maplibregl.Map({
      container,
      style: MAP_STYLE,
      center: [c.lng, c.lat],
      zoom: 11,
      attributionControl: { compact: true },
    });
    this.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    if (this.fullscreen()) {
      this.map.addControl(new maplibregl.FullscreenControl(), 'top-right');
    }
    this.map.on('load', () => {
      this.ready = true;
      this.renderMarkers(this.properties());
    });

    // El contenedor puede cambiar de alto (botón "ampliar", split, etc.).
    this.resizeObs = new ResizeObserver(() => this.map?.resize());
    this.resizeObs.observe(container);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.resizeObs?.disconnect();
    this.markers.forEach((m) => m.remove());
    this.markers.clear();
    this.map?.remove();
  }

  private renderMarkers(props: PropertyCard[]): void {
    const map = this.map;
    if (!map) return;
    this.markers.forEach((m) => m.remove());
    this.markers.clear();

    const bounds = new maplibregl.LngLatBounds();
    let count = 0;

    for (const p of props) {
      if (p.latitude == null || p.longitude == null) continue;
      const price = formatCAD(p.price);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'pm-pin';
      // El precio solo no dice de qué propiedad es: el nombre accesible lleva la dirección.
      el.setAttribute('aria-label', `${price} · ${buildAddress(p)}`);
      const label = document.createElement('span');
      label.className = 'pm-pin__b';
      label.textContent = price;
      el.appendChild(label);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.markerSelect.emit(p.id);
      });
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([p.longitude, p.latitude])
        .addTo(map);
      this.markers.set(p.id, marker);
      bounds.extend([p.longitude, p.latitude]);
      count++;
    }

    this.highlight(this.selectedId());
    if (count > 1) map.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 400 });
  }

  private highlight(id: string | null): void {
    this.markers.forEach((m, key) => {
      m.getElement().classList.toggle('pm-pin--sel', key === id);
    });
  }

  private focus(id: string): void {
    const map = this.map;
    const marker = this.markers.get(id);
    if (!marker || !map) return;
    map.flyTo({ center: marker.getLngLat(), zoom: Math.max(map.getZoom(), 14), duration: 500 });
  }
}
