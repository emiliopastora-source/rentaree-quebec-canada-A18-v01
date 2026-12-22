import { Component, computed, inject, input, ChangeDetectionStrategy } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { MatTooltipModule } from '@angular/material/tooltip';
import { LanguageService, LOCALES } from '../../core/i18n/language.service';
import { ModoLuz, RelojMapa, Velocidad, fechaHoy, horaDe } from './reloj';

/**
 * Reloj de la carte vivante: fecha y hora de Montréal, lectura, velocidad y
 * luz. 'completo' en escritorio ancho; 'medio' sin fecha ni velocidades;
 * 'movil' además con un solo botón de luz que va rotando.
 */
@Component({
  selector: 'app-lm-clock',
  imports: [NgTemplateOutlet, TranslocoDirective, MatTooltipModule],
  template: `
    <div class="top glass" role="group" *transloco="let t" [attr.aria-label]="t('liveMap.clock.label')">
      <p class="clk">
        @if (modo() === 'completo') { <span class="d">{{ fecha() }}</span> }
        <span class="t tnum">{{ hora() }}</span>
      </p>

      <div class="ctl">
        <button type="button" class="play tap-44" (click)="reloj.alternar()"
          [attr.aria-label]="t(reloj.reproduciendo() ? 'liveMap.clock.pause' : 'liveMap.clock.play')"
          [matTooltip]="t(reloj.reproduciendo() ? 'liveMap.clock.pause' : 'liveMap.clock.play')">
          @if (reloj.reproduciendo()) {
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg>
          } @else {
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
          }
        </button>
        @if (modo() === 'completo') {
          <div class="spd" role="group" [attr.aria-label]="t('liveMap.clock.speed')">
            @for (v of velocidades; track v) {
              <button type="button" class="tnum" [class.on]="!reloj.enVivo() && reloj.velocidad() === v"
                [attr.aria-pressed]="!reloj.enVivo() && reloj.velocidad() === v"
                (click)="reloj.fijarVelocidad(v)">×{{ v }}</button>
            }
          </div>
        }
        @if (reloj.enVivo()) {
          <span class="vivo"><span class="dot" aria-hidden="true"></span>{{ t('liveMap.clock.live') }}</span>
        } @else {
          <button type="button" class="vivo vivo--btn tap-44" (click)="reloj.volverAlDirecto()"
            [attr.aria-label]="t('liveMap.clock.backLive')" [matTooltip]="t('liveMap.clock.backLive')">
            <span class="dot dot--off" aria-hidden="true"></span>{{ t('liveMap.clock.live') }}
          </button>
        }
      </div>

      <div class="luz" role="group" [attr.aria-label]="t('liveMap.clock.light')">
        @if (modo() === 'movil') {
          <button type="button" class="on tap-44" (click)="reloj.ciclarLuz()"
            [attr.aria-label]="t('liveMap.clock.lightNow', { mode: t('liveMap.light.' + reloj.modoLuz()) })">
            <ng-container *ngTemplateOutlet="icono; context: { $implicit: reloj.modoLuz() }" />
          </button>
        } @else {
          @for (m of modos; track m) {
            <button type="button" class="tap-44" [class.on]="reloj.modoLuz() === m" [attr.aria-pressed]="reloj.modoLuz() === m"
              (click)="reloj.modoLuz.set(m)" [attr.aria-label]="t('liveMap.light.' + m)"
              [matTooltip]="t('liveMap.light.' + m) + ' (N)'">
              <ng-container *ngTemplateOutlet="icono; context: { $implicit: m }" />
            </button>
          }
        }
      </div>
    </div>

    <ng-template #icono let-m>
      @switch (m) {
        @case ('auto') { <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg> }
        @case ('dia') { <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg> }
        @case ('dorada') { <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M6.5 14.5a5.5 5.5 0 0 1 11 0"/><path d="M12 4v3M4.6 8.6l2 2M19.4 8.6l-2 2"/></svg> }
        @default { <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg> }
      }
    </ng-template>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    .top { display: flex; align-items: center; gap: 14px; padding: 7px 10px 7px 20px; border-radius: var(--pill); }
    .clk { display: flex; align-items: baseline; gap: 12px; white-space: nowrap; }
    .d { font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink3); font-weight: 600; }
    .t { font-family: var(--serif); font-size: 30px; font-weight: 500; line-height: 1; min-width: 76px; }

    .ctl, .luz { display: flex; align-items: center; gap: 6px; padding-left: 14px; border-left: 1px solid var(--line2); }
    button { border: 0; background: none; cursor: pointer; font: inherit; color: inherit; }
    button:active { transform: scale(0.95); }
    .play {
      display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--pill);
      background: var(--espresso); color: var(--cream); transition: transform var(--dur-press) var(--ease-out);
    }
    .play .i { width: 15px; height: 15px; }
    .spd { display: flex; border: 1px solid var(--line2); border-radius: var(--pill); padding: 2px; }
    .spd button { height: 26px; padding: 0 9px; border-radius: var(--pill); font-size: 11.5px; font-weight: 700; color: var(--ink3); }
    .spd button.on { background: var(--linen2); color: var(--ink); }

    .vivo {
      display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px;
      border-radius: var(--pill); font-size: 11px; font-weight: 700; letter-spacing: 0.08em;
      text-transform: uppercase; color: var(--sage-ink); white-space: nowrap;
    }
    .vivo--btn { color: var(--ink3); border: 1px solid var(--line2); }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--sage); animation: pulso 1.6s infinite; }
    .dot--off { background: var(--ink4); animation: none; }
    @keyframes pulso {
      0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--sage) 35%, transparent); }
      50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--sage) 0%, transparent); }
    }

    .luz { gap: 2px; padding-left: 12px; }
    .luz button {
      display: grid; place-items: center; width: 30px; height: 30px; border-radius: var(--pill); color: var(--ink3);
      transition: background-color var(--dur-fast) ease, color var(--dur-fast) ease, transform var(--dur-press) var(--ease-out);
    }
    .luz button.on { background: var(--bronze); color: var(--cream); }
    .luz .i { width: 16px; height: 16px; }
    @media (hover: hover) and (pointer: fine) {
      .luz button:not(.on):hover, .spd button:not(.on):hover { color: var(--ink); }
      .vivo--btn:hover { border-color: var(--line-strong); color: var(--ink); }
    }
    @media (pointer: coarse) {
      .top { padding-left: 16px; gap: 10px; }
      .t { font-size: 26px; min-width: 0; }
    }
  `],
})
export class LmClockComponent {
  readonly reloj = inject(RelojMapa);
  private readonly lang = inject(LanguageService).lang;

  readonly modo = input<'completo' | 'medio' | 'movil'>('completo');

  readonly velocidades: Velocidad[] = [1, 60, 300];
  readonly modos: ModoLuz[] = ['auto', 'dia', 'dorada', 'noche'];

  readonly hora = computed(() => horaDe(this.reloj.minuto(), LOCALES[this.lang()]));
  readonly fecha = computed(() => {
    this.reloj.sol(); // cambia a medianoche: la fecha también
    return fechaHoy(LOCALES[this.lang()]);
  });
}
