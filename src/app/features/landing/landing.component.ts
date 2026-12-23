import {
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  signal,
  viewChildren,
  ChangeDetectionStrategy
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { AppHeaderComponent } from '../../core/layout/app-header.component';
import { BrandComponent } from '../../core/layout/brand.component';
import { formatNumber } from '../../core/util/format';

/** Habitaciones de ejemplo del bloque "dimensiones": el total ES la suma. */
const SALAS = [
  { k: 'salon', w: 4.2, l: 5.1 },
  { k: 'chambre', w: 3.4, l: 3.9 },
  { k: 'cuisine', w: 3.05, l: 3.6 },
];

/**
 * Landing pública. CSS propio sobre CSS grid (sin Material), móvil primero.
 *
 * Movimiento (criterio de Emil Kowalski): una sola entrada del hero, escalonada
 * de forma no uniforme; revelado de secciones al entrar en pantalla (una vez,
 * solo opacity + transform, con ease-out fuerte); el plano se "dibuja" una vez
 * porque explica lo que se vende. Nada de esto se repite ni bloquea la
 * interacción, y con movimiento reducido queda en un simple fundido.
 */
@Component({
  selector: 'app-landing',
  imports: [RouterLink, TranslocoDirective, AppHeaderComponent, BrandComponent],
  host: { '[class.reveal-ready]': 'revealReady()' },
  template: `
    <ng-container *transloco="let t">
      <!-- La misma barra que el resto de la app (decisión del propietario). -->
      <app-header />

      <main id="main">
        <!-- HERO: la propuesta a la izquierda, la prueba (el escaneo real) a la derecha. -->
        <section class="wrap hero">
          <div class="hero__txt">
            <span class="eyebrow in" style="--i:0">{{ t('landing.hero.eyebrow') }}</span>
            <h1 class="display in" style="--i:1">
              {{ t('landing.hero.title1') }} <em>{{ t('landing.hero.title2') }}</em>
            </h1>
            <p class="lead in" style="--i:2">{{ t('landing.hero.lead') }}</p>
            <div class="cta in" style="--i:3">
              <a routerLink="/propiedades" class="btn btn--pri btn--lg">
                {{ t('landing.hero.ctaExplore') }}
                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
              </a>
              <a href="#escaneo" class="btn btn--lg">{{ t('landing.hero.ctaScan') }}</a>
            </div>
            <ul class="proof in" style="--i:4">
              <li>
                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5M12 12v10"/></svg>
                {{ t('landing.hero.proofTour') }}
              </li>
              <li>
                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h18M3 8v8M21 8v8M8 10v4M13 10v4M18 10v4"/></svg>
                {{ t('landing.hero.proofDims') }}
              </li>
              <li>
                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
                {{ t('landing.hero.proofPlaces') }}
              </li>
            </ul>
          </div>

          <figure class="shot">
            <div class="shot__frame">
              <!-- Autoplay solo si el sistema no pide menos movimiento (WCAG 2.2.2);
                   los controles quedan siempre. -->
              <video src="videos/short-intro-480p.mp4"
                [autoplay]="!reduceMotion()" [loop]="!reduceMotion()"
                muted playsinline controls preload="metadata"
                [attr.aria-label]="t('landing.video.title')"></video>
              <span class="cota cota--a" aria-hidden="true">{{ t('landing.plan.salon') }} <b>{{ dim(4.2, 5.1) }}</b></span>
              <span class="cota cota--b" aria-hidden="true">{{ t('landing.plan.cuisine') }} <b>{{ dim(3.05, 3.6) }}</b></span>
            </div>
            <figcaption>
              <span class="trust">
                <svg viewBox="0 0 24 24" class="i" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5M12 12v10"/></svg>
                {{ t('landing.badge') }}
              </span>
              <span>{{ t('landing.video.caption') }}</span>
            </figcaption>
          </figure>
        </section>

        <!-- QUÉ TRAE CADA ANUNCIO: bento en grid. El azul pizarra solo en las dos
             celdas que son el diferenciador. -->
        <section id="incluye" class="wrap sec">
          <header class="sec__h" #rv data-reveal>
            <span class="eyebrow">{{ t('landing.includes.eyebrow') }}</span>
            <h2>{{ t('landing.includes.title') }}</h2>
            <p class="lead">{{ t('landing.includes.lead') }}</p>
          </header>

          <ul class="bento">
            <li class="cell cell--tour" #rv data-reveal style="--d:0ms">
              <span class="trust">{{ t('landing.badge') }}</span>
              <h3>{{ t('landing.includes.tour.k') }}</h3>
              <p>{{ t('landing.includes.tour.v') }}</p>
              <svg class="iso" viewBox="0 0 220 140" aria-hidden="true">
                <path d="M110 18 196 62 110 106 24 62Z"/>
                <path d="M24 62v38l86 44 86-44V62"/>
                <path d="M110 106v38M67 40l86 44M153 40 67 84"/>
              </svg>
            </li>

            <li class="cell cell--dims" #rv data-reveal style="--d:70ms">
              <span class="trust">{{ t('landing.includes.dims.k') }}</span>
              <p>{{ t('landing.includes.dims.v') }}</p>
              <dl class="rooms">
                @for (s of salas; track s.k) {
                  <div>
                    <dt>{{ t('landing.plan.' + s.k) }}</dt>
                    <dd class="tnum">{{ dim(s.w, s.l) }} <b>{{ m2(s.w * s.l) }}</b></dd>
                  </div>
                }
                <div class="rooms__tot">
                  <dt>{{ t('landing.includes.total') }}</dt>
                  <dd class="tnum"><b>{{ m2(total()) }}</b></dd>
                </div>
              </dl>
            </li>

            <li class="cell cell--photo" #rv data-reveal style="--d:120ms">
              <svg class="i big" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><circle cx="12" cy="13" r="3.5"/></svg>
              <h3>{{ t('landing.includes.photos.k') }}</h3>
              <p>{{ t('landing.includes.photos.v') }}</p>
            </li>
          </ul>
        </section>

        <!-- CÓMO FUNCIONA -->
        <section id="steps" class="wrap sec">
          <header class="sec__h" #rv data-reveal>
            <span class="eyebrow">01 — 03</span>
            <h2>{{ t('landing.steps.title') }}</h2>
          </header>
          <ol class="steps">
            @for (s of pasos; track s; let i = $index) {
              <li #rv data-reveal [style.--d]="(i * 60) + 'ms'">
                <span class="steps__n">0{{ i + 1 }}</span>
                <h3>{{ t('landing.steps.' + s + '.title') }}</h3>
                <p>{{ t('landing.steps.' + s + '.text') }}</p>
              </li>
            }
          </ol>
          <div class="types" #rv data-reveal>
            <span class="eyebrow eyebrow--muted">{{ t('landing.types.title') }}</span>
            <ul>
              @for (type of types; track type) {
                <li class="chip chip--nodot">{{ t('property.types.' + type) }}</li>
              }
            </ul>
          </div>
        </section>

        <!-- BANDA ESPRESSO: servicio de escaneo para propietarios. -->
        <section id="escaneo" class="band">
          <div class="wrap band__in">
            <div class="band__txt" #rv data-reveal>
              <span class="eyebrow">{{ t('landing.scan.eyebrow') }}</span>
              <h2>{{ t('landing.scan.title1') }} <em>{{ t('landing.scan.title2') }}</em></h2>
              <p class="lead">{{ t('landing.scan.lead') }}</p>
              <a routerLink="/propiedades/nueva" class="btn btn--bronze btn--lg">{{ t('landing.scan.cta') }}</a>
            </div>

            <figure class="plan" #rv data-reveal style="--d:80ms" aria-hidden="true">
              <div class="plan__bar">
                <span class="eyebrow">{{ t('landing.scan.plan.k') }}</span>
                <span class="plan__chip">{{ t('landing.badge') }}</span>
              </div>
              <svg viewBox="0 0 360 264" class="plan__svg">
                <path pathLength="1" class="w" d="M20 24h320v196H20z"/>
                <path pathLength="1" class="w" d="M196 24v116h144M20 140h100v80M196 176v44"/>
                <path pathLength="1" class="door" d="M196 176a30 30 0 0 1 30 30"/>
                <text x="100" y="88">{{ t('landing.plan.salon') }}</text>
                <text x="264" y="88">{{ t('landing.plan.cuisine') }}</text>
                <text x="66" y="188">{{ t('landing.plan.chambre') }}</text>
                <text x="268" y="188">{{ t('landing.plan.bureau') }}</text>
                <path pathLength="1" class="tk" d="M20 242h320M20 236v12M340 236v12"/>
              </svg>
              <div class="plan__read">
                <span class="eyebrow">{{ t('landing.scan.dims.k') }}</span>
                <span class="tnum">{{ t('landing.plan.width') }}</span>
              </div>
            </figure>
          </div>

          <ul class="wrap specs">
            @for (k of specs; track k; let i = $index) {
              <li #rv data-reveal [style.--d]="(i * 60) + 'ms'">
                <b>{{ t('landing.scan.' + k + '.k') }}</b>
                <span>{{ t('landing.scan.' + k + '.v') }}</span>
              </li>
            }
          </ul>
        </section>

        <!-- TESTIMONIOS -->
        <section class="wrap sec">
          <header class="sec__h" #rv data-reveal>
            <span class="eyebrow">Québec</span>
            <h2>{{ t('landing.quotes.title') }}</h2>
          </header>
          <div class="quotes">
            @for (q of quotes; track q; let i = $index) {
              <figure class="card quote" #rv data-reveal [style.--d]="(i * 70) + 'ms'">
                <blockquote>“{{ t('landing.quotes.' + q + '.text') }}”</blockquote>
                <figcaption>
                  <b>{{ t('landing.quotes.' + q + '.name') }}</b>
                  <span>{{ t('landing.quotes.' + q + '.place') }}</span>
                </figcaption>
              </figure>
            }
          </div>
        </section>
      </main>

      <footer class="wrap foot">
        <div class="foot__cta" #rv data-reveal>
          <span class="eyebrow">{{ t('landing.hero.eyebrow') }}</span>
          <h2>{{ t('landing.cta.title') }}</h2>
          <p class="lead">{{ t('landing.motto') }}</p>
          <a routerLink="/propiedades" class="btn btn--pri btn--lg">{{ t('landing.cta.button') }}</a>
        </div>
        <div class="foot__meta">
          <app-brand link="/" />
          <span class="muted">{{ t('landing.footer.note') }}</span>
        </div>
      </footer>
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    /* Las anclas (#escaneo…) quedan bajo la barra fija, no tapadas por ella. */
    section { scroll-margin-top: calc(var(--top) + 24px); }

    /* — Tipografía de la página — */
    .display { font-size: var(--fs-display); font-weight: 500; line-height: 1.02; letter-spacing: -0.012em; }
    .lead { color: var(--ink2); font-size: calc(var(--fs-base) + 2px); line-height: 1.6; max-width: 54ch; }
    h2 { font-size: clamp(32px, 4.6vw, 48px); font-weight: 500; letter-spacing: -0.008em; }
    h2 em { font-style: italic; color: var(--bronze); font-weight: 500; }

    /* — Hero — */
    .hero { display: grid; gap: 40px; padding-block: 28px 64px; }
    .hero__txt { display: flex; flex-direction: column; gap: 20px; }
    .cta { display: flex; flex-wrap: wrap; gap: 10px; }
    .proof { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px 20px; }
    .proof li { display: flex; align-items: center; gap: 8px; font-size: var(--fs-sm); color: var(--ink2); }
    .proof .i { color: var(--slate); }

    .shot { display: flex; flex-direction: column; gap: 14px; }
    .shot__frame {
      position: relative; border-radius: var(--r-lg); overflow: hidden;
      background: var(--espresso); box-shadow: var(--shadow-lg); border: 1px solid var(--line2);
    }
    .shot video { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; }
    .shot figcaption { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: var(--fs-xs); color: var(--ink3); }

    /* Cotas flotantes sobre el escaneo: la medida real, a la vista. */
    .cota {
      position: absolute; display: inline-flex; align-items: baseline; gap: 6px;
      padding: 6px 11px; border-radius: var(--pill);
      background: var(--scrim); color: var(--ink2); font-size: 11.5px; font-weight: 600;
      box-shadow: var(--shadow); pointer-events: none;
    }
    .cota b { font-family: var(--serif); font-size: 16px; font-weight: 600; color: var(--slate-ink); }
    .cota--a { top: 14px; left: 14px; }
    .cota--b { top: 14px; right: 14px; }

    /* — Secciones — */
    .sec { padding-block: 56px; }
    .sec__h { display: flex; flex-direction: column; gap: 14px; margin-bottom: 32px; max-width: 720px; }

    .bento { list-style: none; margin: 0; padding: 0; display: grid; gap: 14px; }
    .cell {
      position: relative; display: flex; flex-direction: column; gap: 12px; padding: 24px;
      background: var(--card); border: 1px solid var(--line); border-radius: var(--r-lg);
      box-shadow: var(--shadow); overflow: hidden;
    }
    .cell .trust { align-self: flex-start; }
    .cell h3 { font-size: 26px; font-weight: 600; }
    .cell p { color: var(--ink2); font-size: var(--fs-sm); max-width: 44ch; }
    .cell--tour { background: linear-gradient(180deg, var(--card), var(--slate-soft)); }
    .iso { width: min(260px, 70%); margin-top: auto; align-self: flex-end; fill: none; stroke: var(--slate); stroke-width: 1.2; stroke-linejoin: round; }
    .big { width: 30px; height: 30px; color: var(--bronze); }

    .rooms { margin: 6px 0 0; display: flex; flex-direction: column; }
    .rooms div { display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); }
    .rooms dt { font-weight: 600; }
    .rooms dd { margin: 0; color: var(--ink3); font-size: var(--fs-sm); }
    .rooms dd b { margin-left: 10px; color: var(--slate-ink); font-family: var(--serif); font-size: 18px; }
    .rooms__tot { border-bottom: 0 !important; border-top: 1.5px solid var(--slate); margin-top: -1px; }
    .rooms__tot dt { color: var(--slate-ink); }
    .rooms__tot dd b { font-size: 22px; }

    /* — Pasos — */
    .steps { list-style: none; margin: 0 0 40px; padding: 0; display: grid; gap: 28px; }
    .steps li { border-top: 1px solid var(--line2); padding-top: 18px; display: flex; flex-direction: column; gap: 8px; }
    .steps__n { font-family: var(--serif); font-style: italic; font-size: 44px; line-height: 1; color: var(--bronze); }
    .steps h3 { font-size: 25px; }
    .steps p { color: var(--ink2); }
    .types { display: flex; flex-direction: column; gap: 12px; }
    .types ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }

    /* — Banda espresso — */
    .band { background: var(--espresso); color: var(--cream); padding-block: 64px 48px; }
    .band__in { display: grid; gap: 40px; align-items: center; }
    .band__txt { display: flex; flex-direction: column; align-items: flex-start; gap: 18px; }
    .band h2 { color: var(--cream); }
    .band h2 em { color: var(--bronze-l); }
    .band .eyebrow { color: var(--bronze-l); }
    .band .lead { color: rgb(251 248 242 / 0.74); }

    .plan { margin: 0; border: 1px solid rgb(251 248 242 / 0.14); border-radius: var(--r-lg); background: rgb(251 248 242 / 0.04); overflow: hidden; }
    .plan__bar, .plan__read { display: flex; align-items: center; justify-content: space-between; padding: 12px 18px; }
    .plan__bar { border-bottom: 1px solid rgb(251 248 242 / 0.12); }
    .plan__read { border-top: 1px solid rgb(251 248 242 / 0.12); }
    .plan__read .tnum { font-family: var(--serif); font-size: 22px; }
    .plan__chip { padding: 3px 10px; border-radius: var(--pill); background: var(--slate); color: #fff; font-size: 11px; font-weight: 700; }
    .plan__svg { width: 100%; padding: 18px 22px; fill: none; stroke-linecap: round; }
    .plan__svg .w { stroke: var(--cream); stroke-width: 1.5; }
    .plan__svg .door { stroke: var(--bronze-l); stroke-width: 1.5; }
    .plan__svg .tk { stroke: var(--bronze-l); stroke-width: 1; }
    .plan__svg text { fill: rgb(251 248 242 / 0.7); stroke: none; font: 600 12px var(--font); text-anchor: middle; }

    .specs { list-style: none; margin: 0 auto; padding-top: 40px; display: grid; gap: 18px; }
    .specs li { display: flex; flex-direction: column; gap: 4px; padding-top: 14px; border-top: 1px solid rgb(251 248 242 / 0.14); }
    .specs b { font-family: var(--serif); font-size: 21px; font-weight: 600; }
    .specs span { color: rgb(251 248 242 / 0.7); font-size: var(--fs-sm); }

    /* — Testimonios — */
    .quotes { display: grid; gap: 14px; }
    .quote { margin: 0; padding: 24px; display: flex; flex-direction: column; gap: 18px; }
    .quote blockquote { margin: 0; font-family: var(--serif); font-style: italic; font-size: 22px; line-height: 1.3; }
    .quote figcaption { display: flex; flex-direction: column; gap: 2px; margin-top: auto; }
    .quote figcaption span { font-size: var(--fs-xs); color: var(--ink3); }

    /* — Cierre — */
    .foot { padding-block: 64px calc(28px + env(safe-area-inset-bottom, 0px)); }
    .foot__cta { display: flex; flex-direction: column; align-items: flex-start; gap: 18px; padding-bottom: 48px; }
    .foot__cta h2 { font-size: clamp(34px, 5.4vw, 60px); max-width: 18ch; }
    .foot__meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding-top: 20px; border-top: 1px solid var(--line); font-size: var(--fs-xs); }

    /* — Pantallas medianas y grandes (móvil primero) — */
    @media (min-width: 760px) {
      .bento { grid-template-columns: repeat(6, 1fr); }
      .cell--tour { grid-column: span 4; grid-row: span 2; min-height: 360px; }
      .cell--dims { grid-column: span 2; grid-row: span 2; }
      .cell--photo { grid-column: span 6; flex-direction: row; align-items: center; gap: 18px; }
      .cell--photo h3 { font-size: 22px; }
      .steps, .specs, .quotes { grid-template-columns: repeat(3, 1fr); }
    }
    @media (min-width: 1040px) {
      .hero { grid-template-columns: 1fr 1.12fr; align-items: center; gap: 64px; padding-block: 56px 96px; }
      .band__in { grid-template-columns: 1.05fr 0.95fr; gap: 64px; }
      .sec { padding-block: 88px; }
    }
    @media (hover: hover) and (pointer: fine) {
      .cell, .quote { transition: transform var(--dur) var(--ease-out), box-shadow var(--dur) var(--ease-out); }
      .cell:hover, .quote:hover { transform: translateY(-2px); box-shadow: var(--shadow-lg); }
    }

    /* — Movimiento — */
    @media (prefers-reduced-motion: no-preference) {
      /* Entrada del hero: escalonado no uniforme (0, 60, 110, 150, 180 ms). */
      .in { animation: rise 560ms var(--ease-out) both; animation-delay: calc(var(--i) * 60ms - var(--i) * var(--i) * 5ms); }
      .shot__frame { animation: reveal 760ms var(--ease-out) 120ms both; }
      .cota { animation: rise 420ms var(--ease-out) both; }
      .cota--a { animation-delay: 620ms; }
      .cota--b { animation-delay: 700ms; }

      /* Revelado al entrar en pantalla (la clase la pone el componente). */
      :host(.reveal-ready) [data-reveal] {
        opacity: 0; transform: translateY(14px);
        transition: opacity 520ms var(--ease-out), transform 520ms var(--ease-out);
        transition-delay: var(--d, 0ms);
      }
      :host(.reveal-ready) [data-reveal].is-in { opacity: 1; transform: none; }

      /* El plano se dibuja una vez: es explicativo, puede durar más. */
      :host(.reveal-ready) .plan path { stroke-dasharray: 1; stroke-dashoffset: 1; transition: stroke-dashoffset 1400ms var(--ease-in-out) 200ms; }
      :host(.reveal-ready) .plan.is-in path { stroke-dashoffset: 0; }
    }
    @keyframes rise { from { opacity: 0; transform: translateY(12px); } }
    @keyframes reveal {
      from { opacity: 0; clip-path: inset(6% 6% 6% 6% round 20px); transform: scale(0.98); }
      to { opacity: 1; clip-path: inset(0 round 20px); transform: none; }
    }
  `],
})
export class LandingComponent implements OnDestroy {
  readonly types = ['cuarto', 'casa', 'apartamento', 'edificio', 'comercial', 'condominio'];
  readonly quotes = ['one', 'two', 'three'];
  readonly pasos = ['one', 'two', 'three'];
  readonly specs = ['tour', 'plan', 'dims'];
  readonly salas = SALAS;
  readonly total = computed(() => SALAS.reduce((s, r) => s + r.w * r.l, 0));

  readonly revealReady = signal(false);

  /**
   * Un vídeo en bucle automático es movimiento no solicitado: si el sistema
   * pide reducirlo, se sirve pausado y con controles (WCAG 2.3.3 / 2.2.2).
   */
  readonly reduceMotion = signal(
    typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  private readonly reveals = viewChildren('rv', { read: ElementRef });
  private readonly io =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          (entries) => {
            for (const e of entries) {
              if (e.isIntersecting) {
                e.target.classList.add('is-in');
                this.io?.unobserve(e.target);
              }
            }
          },
          { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
        )
      : null;

  constructor() {
    // Los elementos aparecen cuando Transloco termina de cargar: se leen con
    // consultas de señal dentro de un effect (corre tras el render).
    effect(() => {
      const els = this.reveals();
      if (!this.io || !els.length) return;
      for (const el of els) this.io.observe(el.nativeElement as Element);
      this.revealReady.set(true);
    });
  }

  /** "4,20 × 5,10 m" en el idioma activo. */
  dim(w: number, l: number): string {
    return `${formatNumber(w)} × ${formatNumber(l)} m`;
  }

  m2(v: number): string {
    return `${formatNumber(v, 1)} m²`;
  }

  ngOnDestroy(): void {
    this.io?.disconnect();
  }
}
