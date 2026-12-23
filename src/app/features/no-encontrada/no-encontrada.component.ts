import { Component, OnDestroy, inject, ChangeDetectionStrategy } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { MatButtonModule } from '@angular/material/button';
import { AppHeaderComponent } from '../../core/layout/app-header.component';

/**
 * Página 404: una dirección que no existe (antes llevaba a la landing sin decir
 * nada). Vercel sirve index.html con 200 para cualquier ruta, así que se pide a
 * los buscadores que no la indexen.
 */
@Component({
  selector: 'app-no-encontrada',
  imports: [RouterLink, TranslocoDirective, MatButtonModule, AppHeaderComponent],
  template: `
    <ng-container *transloco="let t">
      <app-header />
      <main id="main" class="wrap nf">
        <span class="eyebrow">404</span>
        <h1>{{ t('notFound.title') }}</h1>
        <p>{{ t('notFound.lead') }}</p>
        <div class="nf__acts">
          <a mat-flat-button routerLink="/propiedades">{{ t('notFound.properties') }}</a>
          <a mat-stroked-button routerLink="/mapa">{{ t('nav.liveMap') }}</a>
        </div>
      </main>
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    .nf {
      min-height: calc(100dvh - var(--top) - env(safe-area-inset-top, 0px));
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: var(--s3); text-align: center; padding-block: var(--s7);
    }
    .nf h1 { font-size: var(--fs-h1); font-weight: 500; }
    .nf p { color: var(--ink2); max-width: 44ch; }
    .nf__acts { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--s3); margin-top: var(--s3); }
  `],
})
export class NoEncontradaComponent implements OnDestroy {
  private readonly meta = inject(Meta);

  constructor() {
    this.meta.updateTag({ name: 'robots', content: 'noindex' });
  }

  ngOnDestroy(): void {
    this.meta.removeTag('name="robots"');
  }
}
