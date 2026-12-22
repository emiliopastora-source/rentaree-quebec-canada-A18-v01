import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LanguageService, LANGUAGES } from './language.service';
import { AppLanguage } from '../models/database.types';

/**
 * Selector FR · EN · ES en píldora, como el de la referencia. Códigos de
 * idioma, no banderas: una bandera representa un país, no una lengua — y en
 * Canadá eso no es un detalle menor. Es CSS propio (no Material) porque vive
 * también en la landing.
 */
@Component({
  selector: 'app-language-switcher',
  imports: [TranslocoDirective],
  template: `
    <div class="langs" *transloco="let t" role="group" [attr.aria-label]="t('common.language')">
      @for (l of languages; track l) {
        <button
          type="button"
          class="lang"
          [class.on]="svc.lang() === l"
          [attr.aria-pressed]="svc.lang() === l"
          [attr.aria-label]="t('common.languages.' + l)"
          (click)="svc.set(l)"
        >{{ l.toUpperCase() }}</button>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    .langs {
      display: inline-flex; align-items: center; gap: 2px; padding: 3px;
      border: 1px solid var(--line2); border-radius: var(--pill); background: var(--card);
    }
    .lang {
      min-width: 36px; height: 30px; padding: 0 9px;
      border: 0; border-radius: var(--pill); background: none; cursor: pointer;
      font-size: 11.5px; font-weight: 700; letter-spacing: .04em; color: var(--ink3);
      transition: background-color var(--dur-fast) ease, color var(--dur-fast) ease,
        transform var(--dur-press) var(--ease-out);
    }
    .lang:active { transform: scale(0.96); }
    .lang.on { background: var(--espresso); color: var(--cream); }
    @media (hover: hover) and (pointer: fine) {
      .lang:not(.on):hover { color: var(--ink); }
    }
    /* En táctil cada botón llega a 44px de ancho y 40px de alto: no se
       superponen áreas táctiles entre vecinos. */
    @media (pointer: coarse) {
      .lang { min-width: 44px; height: 40px; }
    }
  `],
})
export class LanguageSwitcherComponent {
  readonly svc = inject(LanguageService);
  readonly languages: AppLanguage[] = LANGUAGES;
}
