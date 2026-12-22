import { Component, input, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

/**
 * Marca de Rentaree: sello circular con una casa y una cota (la medida real,
 * que es el diferenciador) + nombre en Cormorant y lema en mayúsculas
 * espaciadas, con la misma composición que la marca de la referencia.
 */
@Component({
  selector: 'app-brand',
  imports: [RouterLink, TranslocoDirective],
  template: `
    <a class="brand" [routerLink]="link()" *transloco="let t">
      <svg class="brand__mark" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="18.75" class="ring" />
        <path d="M12 19.5 20 12.5l8 7" />
        <path d="M14.5 17.6V25.5h11v-7.9" />
        <path d="M14.5 29.5h11M14.5 28v3M25.5 28v3" class="cota" />
      </svg>
      <span class="brand__txt">
        <b>Rentaree</b>
        @if (tagline()) {
          <small>{{ t('brand.tagline') }}</small>
        }
      </span>
    </a>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    .brand {
      display: inline-flex; align-items: center; gap: 11px;
      min-height: var(--touch); color: var(--ink); text-decoration: none;
    }
    .brand__mark { width: 36px; height: 36px; flex: none; fill: none; stroke: var(--walnut);
      stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
    .ring { stroke: var(--oak); }
    .cota { stroke: var(--bronze); }
    .brand__txt b {
      display: block; font-family: var(--serif); font-weight: 600;
      font-size: 24px; letter-spacing: .02em; line-height: .9;
    }
    .brand__txt small {
      display: block; margin-top: 4px; font-weight: 600; font-size: 9px;
      letter-spacing: .32em; text-transform: uppercase; color: var(--ink3);
    }
    @media (max-width: 420px) {
      .brand__txt small { display: none; }
      .brand__txt b { font-size: 22px; }
    }
  `],
})
export class BrandComponent {
  /** Destino del enlace: la landing en páginas públicas, el listado en la app. */
  readonly link = input('/');
  readonly tagline = input(true);
}
