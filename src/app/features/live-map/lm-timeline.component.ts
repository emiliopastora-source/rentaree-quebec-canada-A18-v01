import { Component, computed, inject, input, output, ChangeDetectionStrategy } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LanguageService, LOCALES } from '../../core/i18n/language.service';
import { DIA_FIN, DIA_INICIO, RelojMapa, horaDe } from './reloj';
import { VisitaDia } from './live-map.model';

const SPAN = DIA_FIN - DIA_INICIO;
const pct = (min: number) => Math.max(0, Math.min(100, ((min - DIA_INICIO) / SPAN) * 100));

/**
 * Línea del día de 6 h a 22 h ("frise du jour" de la referencia). Las bandas de
 * luz salen del sol real de Montréal (amanecer y atardecer cambian con la
 * fecha); las marcas son las visitas de escaneo de hoy. Arrastrarla mueve el
 * reloj del mapa, y con él la luz de los edificios.
 *
 * La barra es un role=slider con teclado (flechas ±15 min, Re Pág/Av Pág ±1 h);
 * las marcas van en una capa hermana, no dentro del slider.
 */
@Component({
  selector: 'app-lm-timeline',
  imports: [TranslocoDirective],
  template: `
    <section class="tl glass" *transloco="let t" [attr.aria-label]="t('liveMap.tl.label')">
      <div class="per" aria-hidden="true">
        @for (e of etiquetas(); track e.k) { <span [style.left.%]="e.x">{{ t('liveMap.tl.' + e.k) }}</span> }
      </div>
      <div class="pista">
        <div class="bar" role="slider" tabindex="0"
          [attr.aria-label]="t('liveMap.tl.time')"
          [attr.aria-valuemin]="inicio" [attr.aria-valuemax]="fin"
          [attr.aria-valuenow]="valor()" [attr.aria-valuetext]="hora()"
          (pointerdown)="empezar($event)" (pointermove)="mover($event)"
          (pointerup)="soltar($event)" (pointercancel)="soltar($event)"
          (keydown)="teclado($event)">
          @for (b of bandas(); track b.k + b.x) {
            <i class="band" [class]="'band b-' + b.k" [style.left.%]="b.x" [style.width.%]="b.w"></i>
          }
          @for (h of horas; track h) { <i class="tick" [class.f]="h % 3 === 0" [style.left.%]="x(h * 60)"></i> }
          @for (s of soles(); track s.k) {
            <svg class="i sol" [class.puesta]="s.k === 'set'" [style.left.%]="s.x" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 18h18M6.5 14.5a5.5 5.5 0 0 1 11 0"/><path d="M12 5v3M5.6 9.1l1.6 1.6M18.4 9.1l-1.6 1.6"/>
            </svg>
          }
          <i class="fill" [style.transform]="'scaleX(' + frac() + ')'"></i>
          <span class="head-w" [style.transform]="'translateX(' + frac() * 100 + '%)'"><i class="head"></i></span>
        </div>
        <div class="marks">
          @for (v of visitas(); track v.id) {
            <button type="button" class="m" [class.m--ok]="v.estado === 'completado'" [style.left.%]="x(v.minuto)"
              [attr.aria-label]="t('liveMap.today.scan', { time: v.hora }) + ' · ' + v.direccion"
              (click)="elegir.emit(v.propertyId)"></button>
          }
        </div>
      </div>
      <div class="hrs" aria-hidden="true">
        @for (h of horasEtiqueta; track h) { <span [style.left.%]="x(h * 60)">{{ etiquetaHora(h) }}</span> }
      </div>
      <p class="sr-only">{{ t('liveMap.tl.sun', { rise: salida(), set: puesta() }) }}</p>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    .tl { padding: 6px 12px 4px; border-radius: 16px; }
    .per { position: relative; height: 14px; }
    .per span {
      position: absolute; top: 0; transform: translateX(-50%);
      font-size: 9px; letter-spacing: 0.16em; text-transform: uppercase; font-weight: 700;
      color: var(--ink3); white-space: nowrap;
    }
    .pista { position: relative; }
    .bar {
      position: relative; height: 34px; border-radius: 9px; overflow: hidden; cursor: ew-resize;
      background: var(--linen); touch-action: none;
    }
    .bar:focus-visible { outline: 2px solid var(--bronze); outline-offset: 2px; }
    .band { position: absolute; top: 0; bottom: 0; }
    .b-noche { background: var(--espresso-2); opacity: 0.2; }
    .b-dorada { background: var(--bronze-l); opacity: 0.4; }
    .b-dia { background: var(--bronze-soft); }
    .b-mediodia { background: var(--cream); }
    .tick { position: absolute; bottom: 0; width: 1px; height: 5px; background: var(--ink2); opacity: 0.3; }
    .tick.f { height: 9px; opacity: 0.45; }
    .sol { position: absolute; top: 2px; width: 13px; height: 13px; transform: translateX(-50%); color: var(--ochre); }
    .sol.puesta { color: var(--terra); }
    .fill {
      position: absolute; inset: 0; transform-origin: 0 50%; pointer-events: none;
      background: color-mix(in srgb, var(--espresso) 6%, transparent);
    }
    .head-w { position: absolute; inset: 0; pointer-events: none; }
    .head { position: absolute; top: 0; bottom: 0; left: -1px; width: 2px; background: var(--espresso); }

    .marks { position: absolute; left: 0; right: 0; bottom: 6px; height: 8px; pointer-events: none; }
    .m {
      position: absolute; bottom: 0; width: max(8px, 5%); height: 8px; padding: 0; border: 0; cursor: pointer;
      border-radius: 5px; background: var(--bronze); box-shadow: 0 0 0 1.5px var(--cream);
      pointer-events: auto; transform-origin: 50% 100%;
      transition: transform var(--dur-fast) var(--ease-out);
    }
    .m::after { content: ''; position: absolute; inset: -14px -2px; }
    .m--ok { background: var(--sage); }
    .m:focus-visible { outline: 2px solid var(--bronze); outline-offset: 2px; }
    @media (hover: hover) and (pointer: fine) {
      .m:hover { transform: scaleY(1.3); }
    }
    .hrs { position: relative; height: 15px; margin-top: 2px; }
    .hrs span { position: absolute; transform: translateX(-50%); font-size: 9.5px; font-weight: 700; color: var(--ink3); white-space: nowrap; }
  `],
})
export class LmTimelineComponent {
  private readonly reloj = inject(RelojMapa);
  private readonly lang = inject(LanguageService).lang;

  readonly visitas = input<VisitaDia[]>([]);
  readonly elegir = output<string>();

  readonly inicio = DIA_INICIO;
  readonly fin = DIA_FIN;
  readonly horas = Array.from({ length: 17 }, (_, i) => 6 + i);
  readonly horasEtiqueta = [6, 8, 10, 12, 14, 16, 18, 20, 22];

  private arrastrando = false;

  readonly valor = computed(() => Math.round(Math.max(DIA_INICIO, Math.min(DIA_FIN, this.reloj.minuto()))));
  readonly frac = computed(() => pct(this.reloj.minuto()) / 100);
  private readonly locale = computed(() => LOCALES[this.lang()]);
  readonly hora = computed(() => horaDe(this.reloj.minuto(), this.locale()));
  readonly salida = computed(() => horaDe(this.reloj.sol().salida, this.locale()));
  readonly puesta = computed(() => horaDe(this.reloj.sol().puesta, this.locale()));

  /** Bandas de luz del día, recortadas a 6–22 h. */
  readonly bandas = computed(() => {
    const s = this.reloj.sol();
    const tramos: { k: string; de: number; a: number }[] = [
      { k: 'noche', de: DIA_INICIO, a: s.salida - 30 },
      { k: 'dorada', de: s.salida - 30, a: s.salida + 60 },
      { k: 'dia', de: s.salida + 60, a: s.mediodia - 60 },
      { k: 'mediodia', de: s.mediodia - 60, a: s.mediodia + 60 },
      { k: 'dia', de: s.mediodia + 60, a: s.puesta - 60 },
      { k: 'dorada', de: s.puesta - 60, a: s.puesta + 30 },
      { k: 'noche', de: s.puesta + 30, a: DIA_FIN },
    ];
    return tramos
      .map((b) => ({ k: b.k, x: pct(b.de), w: pct(b.a) - pct(b.de) }))
      .filter((b) => b.w > 0.2);
  });

  /** Nombres de los momentos del día, centrados en su tramo; los que no caben se omiten. */
  readonly etiquetas = computed(() => {
    const s = this.reloj.sol();
    const centro = (de: number, a: number) => ({ x: (pct(de) + pct(a)) / 2, w: pct(a) - pct(de) });
    return [
      { k: 'dawn', ...centro(s.salida - 30, s.salida + 60) },
      { k: 'morning', ...centro(s.salida + 60, s.mediodia - 60) },
      { k: 'noon', ...centro(s.mediodia - 60, s.mediodia + 60) },
      { k: 'afternoon', ...centro(s.mediodia + 60, s.puesta - 60) },
      { k: 'dusk', ...centro(s.puesta - 60, s.puesta + 30) },
      { k: 'night', ...centro(s.puesta + 30, DIA_FIN) },
    ].filter((e) => e.w >= 7);
  });

  readonly soles = computed(() => {
    const s = this.reloj.sol();
    return [
      { k: 'rise', min: s.salida },
      { k: 'set', min: s.puesta },
    ]
      .filter((x) => x.min > DIA_INICIO && x.min < DIA_FIN)
      .map((x) => ({ k: x.k, x: pct(x.min) }));
  });

  x(min: number): number {
    return pct(min);
  }

  etiquetaHora(h: number): string {
    return new Intl.DateTimeFormat(this.locale(), { hour: 'numeric', timeZone: 'UTC' }).format(Date.UTC(2000, 0, 1, h));
  }

  empezar(ev: PointerEvent): void {
    this.arrastrando = true;
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    this.fijarDesde(ev);
  }

  mover(ev: PointerEvent): void {
    if (this.arrastrando) this.fijarDesde(ev);
  }

  soltar(ev: PointerEvent): void {
    this.arrastrando = false;
    (ev.currentTarget as HTMLElement).releasePointerCapture?.(ev.pointerId);
  }

  teclado(ev: KeyboardEvent): void {
    const pasos: Record<string, number> = {
      ArrowLeft: -15, ArrowDown: -15, ArrowRight: 15, ArrowUp: 15, PageDown: -60, PageUp: 60,
    };
    let m: number | null = null;
    if (ev.key in pasos) m = this.valor() + pasos[ev.key];
    else if (ev.key === 'Home') m = DIA_INICIO;
    else if (ev.key === 'End') m = DIA_FIN;
    if (m == null) return;
    ev.preventDefault();
    ev.stopPropagation();
    this.reloj.fijar(Math.max(DIA_INICIO, Math.min(DIA_FIN, m)));
  }

  private fijarDesde(ev: PointerEvent): void {
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    this.reloj.fijar(DIA_INICIO + f * SPAN);
  }
}
