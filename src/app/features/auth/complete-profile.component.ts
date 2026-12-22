import { Component, computed, inject, input, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AuthService, rutaVolver } from '../../core/auth/auth.service';
import { errorMessage } from '../../core/util/errors';
import { AppHeaderComponent } from '../../core/layout/app-header.component';
import { PHONE_PATTERN } from '../../core/config/constants';

// Se muestra al volver de Google sin teléfono (Google no lo entrega), y antes de
// publicar o editar si sigue faltando (perfilCompletoGuard).
@Component({
  selector: 'app-complete-profile',
  imports: [
    ReactiveFormsModule, RouterLink, TranslocoDirective,
    MatButtonModule, MatFormFieldModule, MatInputModule, AppHeaderComponent,
  ],
  template: `
    <app-header />
    <main id="main" class="page" *transloco="let t">
      <div class="card box">
        <span class="eyebrow">{{ t('landing.hero.eyebrow') }}</span>
        <h1>{{ t('profile.complete.title') }}</h1>
        <p class="lead">{{ t(motivo() === 'publicar' ? 'profile.complete.leadPublish' : 'profile.complete.lead') }}</p>
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <mat-form-field>
            <mat-label>{{ t('profile.complete.phone') }}</mat-label>
            <input matInput type="tel" inputmode="tel" autocomplete="tel"
              placeholder="(514) 555-0142" formControlName="phone" />
            <mat-error>{{ t('profile.complete.hint') }}</mat-error>
          </mat-form-field>
          <!-- Región viva presente siempre; solo su contenido es condicional. -->
          <p class="msg msg--error" role="alert">@if (errorKey(); as key) { {{ t(key) }} } @else if (errorText()) { {{ errorText() }} }</p>
          <button mat-flat-button type="submit" class="submit" [disabled]="busy()">
            {{ busy() ? t('common.saving') : t('profile.complete.submit') }}
          </button>
        </form>
        <!-- Completar se puede posponer: solo publicar lo exige. -->
        <a class="later" [routerLink]="despues()">{{ t('profile.complete.later') }}</a>
      </div>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    .page {
      min-height: calc(100dvh - var(--top) - env(safe-area-inset-top, 0px));
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 20px;
      padding: 24px var(--gutter) calc(24px + env(safe-area-inset-bottom, 0px));
    }
    .box { width: 100%; max-width: 440px; padding: 28px 24px 24px; display: flex; flex-direction: column; gap: 12px; }
    h1 { font-size: 30px; font-weight: 600; }
    .lead { color: var(--ink2); font-size: var(--fs-sm); line-height: 1.55; margin-bottom: 8px; }
    .submit { width: 100%; height: 48px; margin-top: 8px; }
    .later { align-self: center; display: inline-flex; align-items: center; min-height: var(--touch); font-size: var(--fs-sm); }
  `],
})
export class CompleteProfileComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** A dónde seguir después (?volver=), validado por rutaVolver(). */
  readonly volver = input<string>();
  /** 'publicar' cuando viene de perfilCompletoGuard. */
  readonly motivo = input<string>();

  readonly busy = signal(false);
  readonly errorKey = signal<string | null>(null);
  readonly errorText = signal<string | null>(null);

  /** Tras guardar: la ruta pedida, o la carte vivante. */
  private readonly destino = computed(() => rutaVolver(this.volver()) ?? '/mapa');
  /**
   * «Plus tard»: la ruta pedida, salvo que sea publicar o editar, que volvería a
   * traer aquí; entonces, la carte vivante.
   */
  readonly despues = computed(() => (this.motivo() === 'publicar' ? '/mapa' : this.destino()));

  readonly form: FormGroup = this.fb.group({
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
  });

  constructor() {
    void this.guard();
  }

  /** Si ya tiene teléfono, no hay nada que completar: sigue a donde iba. */
  private async guard(): Promise<void> {
    await this.auth.whenReady();
    if (!this.auth.needsProfileCompletion()) {
      await this.router.navigateByUrl(this.destino());
    }
  }

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.errorKey.set(null);
    this.errorText.set(null);
    try {
      await this.auth.completeProfilePhone(this.form.getRawValue().phone);
      await this.router.navigateByUrl(this.destino());
    } catch (e) {
      // Antes se ignoraba el error y se seguía como si se hubiera guardado.
      const raw = errorMessage(e, '');
      this.errorKey.set(raw ? null : 'common.genericError');
      this.errorText.set(raw || null);
    } finally {
      this.busy.set(false);
    }
  }
}
