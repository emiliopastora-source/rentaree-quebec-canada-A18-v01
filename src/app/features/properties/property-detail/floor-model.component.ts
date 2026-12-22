import {
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
  ChangeDetectionStrategy
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
// Solo tipos: three se descarga con import() dinámico al abrir la maqueta,
// nunca en el paquete inicial ni en el de la ficha.
import type * as Three from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PropertyDimension } from '../../../core/models/database.types';
import { formatNumber } from '../../../core/util/format';

type View = '3d' | 'top';

/** Habitación ya colocada en planta (metros). `i` = índice en la lista original. */
export interface RoomBox {
  i: number;
  name: string;
  w: number;
  l: number;
  x: number;
  z: number;
}

const FT = 0.3048;

/** Ancho y largo en metros; si falta uno, se deduce del área (o √área). */
function roomSize(r: PropertyDimension): { w: number; l: number } | null {
  const k = r.unit === 'ft' ? FT : 1;
  let w = r.width != null ? r.width * k : null;
  let l = r.length != null ? r.length * k : null;
  const a = r.area != null ? r.area * k * k : null;
  if (w == null && l == null && a) w = l = Math.sqrt(a);
  else if (w == null && l && a) w = a / l;
  else if (l == null && w && a) l = a / w;
  return w && l && w > 0 && l > 0 ? { w, l } : null;
}

/**
 * Disposición APROXIMADA: el escaneo da las medidas de cada habitación, no su
 * posición relativa. Se colocan por filas (de mayor a menor) en un rectángulo
 * de proporción razonable. Las medidas de cada pieza son exactas; el plano
 * conjunto es indicativo, y la interfaz lo dice.
 */
export function layoutRooms(rooms: PropertyDimension[]): { boxes: RoomBox[]; width: number; depth: number } {
  const items = rooms
    .map((r, i) => ({ i, name: r.room_name, size: roomSize(r) }))
    .filter((r): r is { i: number; name: string; size: { w: number; l: number } } => r.size != null)
    // El lado largo en horizontal: filas más compactas.
    .map((r) => ({ i: r.i, name: r.name, w: Math.max(r.size.w, r.size.l), l: Math.min(r.size.w, r.size.l) }))
    .sort((a, b) => b.w * b.l - a.w * a.l);
  if (!items.length) return { boxes: [], width: 0, depth: 0 };

  const total = items.reduce((s, r) => s + r.w * r.l, 0);
  const rowMax = Math.max(Math.sqrt(total) * 1.35, ...items.map((r) => r.w));
  const boxes: RoomBox[] = [];
  let x = 0;
  let z = 0;
  let rowDepth = 0;
  let width = 0;
  for (const r of items) {
    if (x > 0 && x + r.w > rowMax + 0.01) {
      z += rowDepth;
      x = 0;
      rowDepth = 0;
    }
    boxes.push({ ...r, x, z });
    x += r.w;
    rowDepth = Math.max(rowDepth, r.l);
    width = Math.max(width, x);
  }
  return { boxes, width, depth: z + rowDepth };
}

// Carta "Lin & Bronze" en la escena (three convierte estos hex sRGB a lineal).
const BG = 0xfbf8f2;
const FLOORS = [0xeadfcb, 0xe3d4bb, 0xefe6d6, 0xdfceb2];
const FLOOR_ON = 0xc79a68; // --bronze-l: selección
const WALL = 0xfffdf9;
const EDGE = 0x6e4b30;
const WALL_H = 1.1; // corte en planta a 1,10 m, como una maqueta de arquitecto

@Component({
  selector: 'app-floor-model',
  // El lienzo lo crea three fuera de la plantilla: sin encapsulación.
  encapsulation: ViewEncapsulation.None,
  imports: [TranslocoDirective, MatButtonModule, MatButtonToggleModule, MatTooltipModule],
  host: {
    class: 'fm',
    '[class.fm--full]': 'expanded()',
    '[class.fm--active]': 'active()',
    '(document:keydown.escape)': 'onEsc()',
  },
  template: `
    <ng-container *transloco="let t">
      <div class="fm__stage">
        <div #canvasHost class="fm__canvas" role="img"
          [attr.aria-label]="t('property.model.aria', { count: count(), area: totalArea() })"></div>

        <span class="trust fm__badge">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 12h18"/><path d="M3 8v8"/><path d="M21 8v8"/><path d="M8 10v4"/><path d="M13 10v4"/><path d="M18 10v4"/>
          </svg>
          {{ t('property.model.badge') }}
        </span>

        @if (!supported()) {
          <p class="fm__msg">{{ t('property.model.unsupported') }}</p>
        } @else if (!ready()) {
          <p class="fm__msg">{{ t('property.model.loading') }}</p>
        } @else if (!active()) {
          <!-- Mientras no se active, deslizar sobre la maqueta desplaza la página. -->
          <button type="button" class="fm__activate" (click)="activate()">
            <span class="fm__pill">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5"/><path d="M12 12v10"/>
              </svg>
              {{ t(coarse ? 'property.model.tapToExplore' : 'property.model.clickToExplore') }}
            </span>
          </button>
        } @else {
          <button mat-flat-button type="button" class="fm__done" (click)="deactivate()">
            {{ t('property.model.done') }}
          </button>
        }
      </div>

      <div class="fm__bar">
        <mat-button-toggle-group hideSingleSelectionIndicator [value]="view()" [disabled]="!ready()"
          (change)="setView($event.value)" [attr.aria-label]="t('property.model.viewLabel')">
          <mat-button-toggle value="3d">{{ t('property.model.view3d') }}</mat-button-toggle>
          <mat-button-toggle value="top">{{ t('property.model.viewTop') }}</mat-button-toggle>
        </mat-button-toggle-group>
        <span class="fm__sp"></span>
        <button mat-icon-button type="button" (click)="recenter()" [disabled]="!ready()"
          [attr.aria-label]="t('property.model.recenter')" [matTooltip]="t('property.model.recenter')">
          <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="3"/><path d="M12 2v4"/><path d="M12 18v4"/><path d="M2 12h4"/><path d="M18 12h4"/>
          </svg>
        </button>
        <button mat-icon-button type="button" (click)="toggleExpanded()" [disabled]="!supported()"
          [attr.aria-label]="t(expanded() ? 'property.model.exitFull' : 'property.model.full')"
          [matTooltip]="t(expanded() ? 'property.model.exitFull' : 'property.model.full')">
          @if (expanded()) {
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 4v5H4"/><path d="M15 4v5h5"/><path d="M9 20v-5H4"/><path d="M15 20v-5h5"/>
            </svg>
          } @else {
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>
            </svg>
          }
        </button>
      </div>
      <p class="fm__hint">{{ t(coarse ? 'property.model.hintTouch' : 'property.model.hintMouse') }}</p>
      <p class="fm__note">{{ t('property.model.note') }}</p>
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    .fm { display: flex; flex-direction: column; gap: var(--s2); }
    .fm__stage {
      position: relative; aspect-ratio: 4 / 3; min-height: 260px; overflow: hidden;
      background: #fbf8f2; border: 1px solid var(--line); border-radius: var(--r);
    }
    @media (min-width: 760px) { .fm__stage { aspect-ratio: 16 / 9; max-height: min(62vh, 640px); } }
    .fm__canvas { position: absolute; inset: 0; }
    .fm__canvas canvas { display: block; width: 100%; height: 100%; outline: none; }
    .fm__badge { position: absolute; left: 12px; top: 12px; z-index: 2; pointer-events: none; }
    .fm__msg {
      position: absolute; inset: 0; display: grid; place-items: center; padding: var(--s5);
      text-align: center; color: var(--ink3); font-size: var(--fs-sm);
    }
    .fm__activate {
      position: absolute; inset: 0; z-index: 1; display: grid; place-items: center;
      border: 0; padding: 0; background: rgb(251 248 242 / 0.08); cursor: pointer;
      touch-action: pan-y pinch-zoom;
    }
    .fm__pill {
      display: inline-flex; align-items: center; gap: 8px; min-height: var(--touch); padding: 0 18px;
      border-radius: var(--pill); background: var(--espresso); color: var(--cream);
      font-weight: 600; font-size: var(--fs-sm); box-shadow: var(--shadow-lg);
      transition: transform var(--dur-press) var(--ease-out);
    }
    .fm__pill svg { width: 18px; height: 18px; }
    .fm__activate:active .fm__pill { transform: scale(0.97); }
    .fm__activate:focus-visible { outline: none; }
    .fm__activate:focus-visible .fm__pill { outline: 2px solid var(--bronze); outline-offset: 3px; }
    .fm__done { position: absolute; right: 12px; top: 10px; z-index: 2; }
    .fm__bar { display: flex; align-items: center; gap: var(--s1); }
    .fm__sp { flex: 1; }
    .fm__hint, .fm__note { font-size: var(--fs-xs); color: var(--ink3); line-height: 1.5; }
    .fm__note { color: var(--ink2); }

    /* Pantalla completa por CSS: funciona también en iPhone, donde
       requestFullscreen no existe para elementos que no son vídeo. */
    .fm--full {
      position: fixed; inset: 0; z-index: 1000; background: var(--bg);
      padding: calc(var(--s3) + env(safe-area-inset-top, 0px)) var(--s3) calc(var(--s3) + env(safe-area-inset-bottom, 0px));
    }
    .fm--full .fm__stage { flex: 1; aspect-ratio: auto; min-height: 0; }
    .fm--full .fm__note { display: none; }

  `],
})
export class FloorModelComponent implements OnDestroy {
  readonly rooms = input.required<PropertyDimension[]>();
  /** Índice (en `rooms`) de la habitación resaltada. */
  readonly selected = input<number | null>(null);
  readonly roomSelect = output<number | null>();

  private readonly zone = inject(NgZone);
  private readonly hostRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly canvasHost = viewChild.required<ElementRef<HTMLDivElement>>('canvasHost');

  readonly coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  private readonly reduced =
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  readonly supported = signal(true);
  readonly ready = signal(false);
  readonly active = signal(false);
  readonly expanded = signal(false);
  readonly view = signal<View>('3d');

  readonly count = computed(() => layoutRooms(this.rooms()).boxes.length);
  /** Suma de las habitaciones, en el formato del idioma activo (signal). */
  readonly totalArea = computed(() => {
    const total = layoutRooms(this.rooms()).boxes.reduce((s, b) => s + b.w * b.l, 0);
    return `${formatNumber(total, 1)} m²`;
  });
  /** "4,80 × 5,20 m" por habitación: se re-formatea al cambiar de idioma. */
  private readonly dimTexts = computed(() =>
    this.rooms().map((r) => {
      const s = roomSize(r);
      return s ? `${formatNumber(s.w)} × ${formatNumber(s.l)} m` : '';
    }),
  );

  private T?: typeof Three;
  private renderer?: Three.WebGLRenderer;
  private scene?: Three.Scene;
  private camera?: Three.PerspectiveCamera;
  private controls?: OrbitControls;
  private group?: Three.Group;
  private floors: Three.Mesh[] = [];
  /** Rótulo pintado en el suelo de cada habitación (índice original → lienzo). */
  private labels = new Map<number, { canvas: HTMLCanvasElement; tex: Three.CanvasTexture; name: string; w: number; l: number }>();
  private disposables: { dispose(): void }[] = [];
  private size = { w: 4, d: 4 };
  private frame = 0;
  private anim = 0;
  private ro?: ResizeObserver;
  private down: { x: number; y: number } | null = null;
  private destroyed = false;

  constructor() {
    afterNextRender(() => this.zone.runOutsideAngular(() => void this.init()));

    // Habitaciones nuevas → escena nueva.
    effect(() => {
      this.rooms();
      if (this.scene) untracked(() => this.build());
    });
    // Idioma → se repintan las cotas (4,80 × 5,20 / 4.80 × 5.20).
    effect(() => {
      const texts = this.dimTexts();
      this.labels.forEach((lb, i) => this.paintLabel(lb, texts[i] ?? ''));
      this.requestRender();
    });
    effect(() => {
      const sel = this.selected();
      this.paintSelection(sel);
    });
  }

  // --- API de la barra (Material) ---
  activate(): void {
    this.active.set(true);
    if (this.controls) this.controls.enabled = true;
  }

  deactivate(): void {
    this.active.set(false);
    if (this.controls) this.controls.enabled = false;
    if (this.expanded()) this.setExpanded(false);
  }

  setView(v: View): void {
    this.view.set(v);
    this.fly(v);
  }

  recenter(): void {
    this.fly(this.view());
  }

  toggleExpanded(): void {
    this.setExpanded(!this.expanded());
  }

  onEsc(): void {
    if (this.expanded()) this.setExpanded(false);
    else if (this.active()) this.deactivate();
  }

  /**
   * Pantalla completa: la API nativa donde existe (la capa superior ignora los
   * contextos de apilamiento de las pestañas de Material); en iPhone, que no la
   * tiene para elementos que no son vídeo, CSS fijo + html.fm-open (styles.scss).
   */
  private setExpanded(on: boolean): void {
    this.expanded.set(on);
    // A pantalla completa no hay página que desplazar: se activa directamente.
    if (on) this.activate();
    document.documentElement.classList.toggle('fm-open', on);
    const host = this.hostRef.nativeElement;
    if (document.fullscreenEnabled) {
      if (on && !document.fullscreenElement) void host.requestFullscreen().catch(() => undefined);
      if (!on && document.fullscreenElement === host) void document.exitFullscreen().catch(() => undefined);
    }
    // La proporción cambia: se reencuadra en cuanto llegue el nuevo tamaño.
    this.refit = true;
  }

  private refit = false;

  /** Salida del modo nativo con el gesto del sistema o Esc del navegador. */
  private onFullscreenChange = (): void => {
    if (!document.fullscreenElement && this.expanded()) this.zone.run(() => this.setExpanded(false));
  };

  // --- Escena ---
  private async init(): Promise<void> {
    let mods: [typeof import('three'), typeof import('three/addons/controls/OrbitControls.js')];
    try {
      mods = await Promise.all([import('three'), import('three/addons/controls/OrbitControls.js')]);
      // Los rótulos se pintan con la fuente de la interfaz: hay que esperarla.
      await document.fonts?.ready;
    } catch {
      this.zone.run(() => this.supported.set(false));
      return;
    }
    if (this.destroyed) return;
    const [T, { OrbitControls }] = mods;
    this.T = T;

    const host = this.canvasHost().nativeElement;
    let renderer: Three.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    } catch {
      this.zone.run(() => this.supported.set(false));
      return;
    }
    // Más de 2× no se ve y en un teléfono 3× cuesta más del doble de píxeles.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(BG);
    host.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new T.Scene();
    scene.add(new T.HemisphereLight(0xffffff, 0xd8c8b0, 2.4));
    const sun = new T.DirectionalLight(0xffffff, 1.4);
    sun.position.set(6, 12, 8);
    scene.add(sun);
    this.scene = scene;

    this.camera = new T.PerspectiveCamera(35, 1, 0.1, 500);

    const controls = new OrbitControls(this.camera, renderer.domElement);
    controls.enableDamping = !this.reduced;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = true;
    controls.maxPolarAngle = Math.PI * 0.47; // nunca por debajo del suelo
    controls.enabled = false;
    controls.addEventListener('change', this.requestRender);
    this.controls = controls;

    host.addEventListener('pointerdown', this.onDown);
    host.addEventListener('pointerup', this.onUp);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);

    this.build();
    this.resize();
    this.place(this.view());
    this.zone.run(() => this.ready.set(true));
  }

  private build(): void {
    const T = this.T;
    const scene = this.scene;
    if (!T || !scene || !this.renderer) return;
    this.clearGroup();

    const { boxes, width, depth } = layoutRooms(this.rooms());
    this.size = { w: Math.max(width, 2), d: Math.max(depth, 2) };
    const group = new T.Group();
    group.position.set(-width / 2, 0, -depth / 2);

    const wallMat = new T.MeshLambertMaterial({ color: WALL });
    const edgeMat = new T.LineBasicMaterial({ color: EDGE, transparent: true, opacity: 0.45 });
    this.disposables.push(wallMat, edgeMat);
    const texts = untracked(() => this.dimTexts());

    boxes.forEach((b, k) => {
      const floorGeo = new T.BoxGeometry(b.w, 0.05, b.l);
      const floorMat = new T.MeshLambertMaterial({ color: FLOORS[k % FLOORS.length] });
      const floor = new T.Mesh(floorGeo, floorMat);
      floor.position.set(b.x + b.w / 2, 0.025, b.z + b.l / 2);
      floor.userData = { room: b.i, base: FLOORS[k % FLOORS.length] };
      group.add(floor);
      this.floors.push(floor);

      // Muros: un anillo extruido (rectángulo menos su interior), en corte.
      const t = Math.min(0.08, Math.min(b.w, b.l) / 4);
      const shape = new T.Shape([
        new T.Vector2(0, 0), new T.Vector2(b.w, 0), new T.Vector2(b.w, b.l), new T.Vector2(0, b.l),
      ]);
      shape.holes.push(new T.Path([
        new T.Vector2(t, t), new T.Vector2(t, b.l - t), new T.Vector2(b.w - t, b.l - t), new T.Vector2(b.w - t, t),
      ]));
      const wallGeo = new T.ExtrudeGeometry(shape, { depth: WALL_H, bevelEnabled: false });
      wallGeo.rotateX(-Math.PI / 2); // plano XY → planta XZ, extrusión hacia arriba
      const walls = new T.Mesh(wallGeo, wallMat);
      walls.position.set(b.x, 0.05, b.z + b.l);
      const edgeGeo = new T.EdgesGeometry(wallGeo, 20);
      walls.add(new T.LineSegments(edgeGeo, edgeMat));
      group.add(walls);
      this.disposables.push(floorGeo, floorMat, wallGeo, edgeGeo);

      // Rótulo sobre el suelo, como las cotas de un plano: escala con el zoom
      // y nunca se solapa con el de la habitación vecina.
      const canvas = document.createElement('canvas');
      const tex = new T.CanvasTexture(canvas);
      tex.colorSpace = T.SRGBColorSpace;
      tex.anisotropy = this.renderer!.capabilities.getMaxAnisotropy();
      const lb = { canvas, tex, name: b.name, w: b.w, l: b.l };
      this.paintLabel(lb, texts[b.i] ?? '');
      const labelGeo = new T.PlaneGeometry(b.w, b.l);
      const labelMat = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
      const label = new T.Mesh(labelGeo, labelMat);
      label.rotation.x = -Math.PI / 2;
      label.position.set(b.x + b.w / 2, 0.052, b.z + b.l / 2);
      group.add(label);
      this.labels.set(b.i, lb);
      this.disposables.push(tex, labelGeo, labelMat);
    });

    // Cuadrícula de 1 m: la escala se lee de un vistazo.
    const side = Math.ceil(Math.max(width, depth) + 4);
    const grid = new T.GridHelper(side, side, 0xd6c8b3, 0xe6dccd);
    grid.position.y = 0.001;
    scene.add(grid);
    this.disposables.push(grid.geometry, grid.material as Three.Material);
    this.gridRef = grid;

    scene.add(group);
    this.group = group;
    this.paintSelection(untracked(() => this.selected()));
    this.requestRender();
  }

  private gridRef?: Three.Object3D;

  private clearGroup(): void {
    if (this.group) this.scene?.remove(this.group);
    if (this.gridRef) this.scene?.remove(this.gridRef);
    this.disposables.forEach((d) => d.dispose());
    this.disposables = [];
    this.floors = [];
    this.labels.clear();
    this.group = undefined;
  }

  private paintSelection(sel: number | null): void {
    for (const f of this.floors) {
      const on = f.userData['room'] === sel;
      (f.material as Three.MeshLambertMaterial).color.setHex(on ? FLOOR_ON : f.userData['base']);
    }
    this.requestRender();
  }

  /**
   * Posición de cámara para cada vista: la distancia mínima a la que las 8
   * esquinas de la planta (con sus muros) caben en pantalla, sea cual sea la
   * proporción del visor. Bisección: 24 pasos, nada que ver en un fotograma.
   */
  private pose(v: View): { pos: Three.Vector3; target: Three.Vector3 } | null {
    const T = this.T;
    if (!T || !this.camera) return null;
    const cam = this.camera.clone();
    cam.updateProjectionMatrix();
    const { w, d } = this.size;
    const target = new T.Vector3(0, 0, 0);
    const polar = v === 'top' ? 0.0005 : 0.92;
    const az = v === 'top' ? 0 : 0.62;
    const dir = new T.Vector3(Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az));
    const corners: Three.Vector3[] = [];
    for (const x of [-w / 2, w / 2]) for (const y of [0, WALL_H]) for (const z of [-d / 2, d / 2]) corners.push(new T.Vector3(x, y, z));
    const fits = (dist: number) => {
      cam.position.copy(target).addScaledVector(dir, dist);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      return corners.every((c) => {
        const p = c.clone().project(cam);
        return Math.abs(p.x) <= 0.86 && Math.abs(p.y) <= 0.8 && p.z < 1;
      });
    };
    let lo = 0.5;
    let hi = 400;
    for (let k = 0; k < 24; k++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    return { pos: target.clone().addScaledVector(dir, hi), target };
  }

  /** Pinta nombre y medidas centrados en el lienzo del suelo, ajustados al ancho. */
  private paintLabel(
    lb: { canvas: HTMLCanvasElement; tex: Three.CanvasTexture; name: string; w: number; l: number },
    dims: string,
  ): void {
    // ~160 px por metro (≈ 2× en un teléfono a zoom normal), con la misma escala
    // en los dos ejes: si se recortara solo uno, el texto saldría estirado.
    const px = Math.min(160, 1024 / lb.w, 1024 / lb.l);
    const cw = Math.round(lb.w * px);
    const ch = Math.round(lb.l * px);
    lb.canvas.width = cw;
    lb.canvas.height = ch;
    const ctx = lb.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cw, ch);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
    const fit = (text: string, weight: number, size: number) => {
      let px = size;
      ctx.font = `${weight} ${px}px ${family}`;
      const max = cw * 0.84;
      const m = ctx.measureText(text).width;
      if (m > max) px = Math.max(10, Math.floor((px * max) / m));
      ctx.font = `${weight} ${px}px ${family}`;
      return px;
    };
    const base = Math.min(cw, ch) * 0.2;
    const n = fit(lb.name, 700, Math.min(72, base));
    const dpx = fit(dims, 600, Math.min(52, base * 0.82));
    const gap = (n + dpx) * 0.18;
    const top = ch / 2 - (n + dpx + gap) / 2;
    ctx.fillStyle = '#2b2119';
    ctx.font = `700 ${n}px ${family}`;
    ctx.fillText(lb.name, cw / 2, top + n / 2);
    ctx.fillStyle = '#5c4f43';
    ctx.font = `600 ${dpx}px ${family}`;
    ctx.fillText(dims, cw / 2, top + n + gap + dpx / 2);
    lb.tex.needsUpdate = true;
  }

  private place(v: View): void {
    const p = this.pose(v);
    if (!p || !this.camera || !this.controls) return;
    this.camera.position.copy(p.pos);
    this.controls.target.copy(p.target);
    const r = Math.hypot(this.size.w, this.size.d);
    this.controls.minDistance = r * 0.35;
    this.controls.maxDistance = r * 4;
    this.controls.update();
    this.requestRender();
  }

  /** Movimiento en pantalla: ease-in-out, ~600ms. Instantáneo si se pide menos movimiento. */
  private fly(v: View): void {
    const p = this.pose(v);
    const cam = this.camera;
    const controls = this.controls;
    if (!p || !cam || !controls) return;
    cancelAnimationFrame(this.anim);
    if (this.reduced) return this.place(v);
    this.zone.runOutsideAngular(() => {
      const p0 = cam.position.clone();
      const t0 = controls.target.clone();
      const start = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - start) / 600);
        const e = k < 0.5 ? 8 * k ** 4 : 1 - (-2 * k + 2) ** 4 / 2;
        cam.position.lerpVectors(p0, p.pos, e);
        controls.target.lerpVectors(t0, p.target, e);
        controls.update();
        this.renderNow();
        if (k < 1) this.anim = requestAnimationFrame(step);
      };
      this.anim = requestAnimationFrame(step);
    });
  }

  private resize(): void {
    const host = this.canvasHost().nativeElement;
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h || !this.renderer || !this.camera) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.refit) {
      this.refit = false;
      this.place(this.view());
    }
    this.requestRender();
  }

  /** Render bajo demanda: un fotograma por cambio; el amortiguado pide los suyos. */
  private requestRender = (): void => {
    if (this.frame || !this.renderer) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const moving = this.controls?.update() ?? false;
      this.renderNow();
      if (moving) this.requestRender();
    });
  };

  private renderNow(): void {
    if (!this.renderer || !this.scene || !this.camera) return;
    this.renderer.render(this.scene, this.camera);
  }

  // Un toque sin arrastre selecciona la habitación que hay debajo.
  private onDown = (e: PointerEvent): void => {
    this.down = { x: e.clientX, y: e.clientY };
  };

  private onUp = (e: PointerEvent): void => {
    const d = this.down;
    this.down = null;
    if (!d || !this.active() || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
    const T = this.T;
    const cam = this.camera;
    const canvas = this.renderer?.domElement;
    if (!T || !cam || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ndc = new T.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new T.Raycaster();
    ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObjects(this.floors, false)[0];
    const room = hit ? (hit.object.userData['room'] as number) : null;
    this.zone.run(() => this.roomSelect.emit(room));
  };

  ngOnDestroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.anim);
    this.ro?.disconnect();
    const host = this.canvasHost().nativeElement;
    host.removeEventListener('pointerdown', this.onDown);
    host.removeEventListener('pointerup', this.onUp);
    this.controls?.removeEventListener('change', this.requestRender);
    this.controls?.dispose();
    this.clearGroup();
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    document.documentElement.classList.remove('fm-open');
    if (document.fullscreenElement === this.hostRef.nativeElement) void document.exitFullscreen().catch(() => undefined);
  }
}
