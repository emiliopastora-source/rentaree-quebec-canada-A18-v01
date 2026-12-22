import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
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
import { AuthService } from '../../core/auth/auth.service';
import { AppHeaderComponent } from '../../core/layout/app-header.component';
import { PHONE_PATTERN } from '../../core/config/constants';

// Se muestra tras el primer login con Google (que no entrega teléfono).
@Component({
  selector: 'app-complete-profile',
  standalone: true,
  imports: [
    ReactiveFormsModule, TranslocoDirective,
    MatButtonModule, MatFormFieldModule, MatInputModule, AppHeaderComponent,
  ],
  template: `
    <app-header />
    <main id="main" class="page" *transloco="let t">
      <div class="card box">
        <span class="eyebrow">{{ t('landing.hero.eyebrow') }}</span>
        <h1>{{ t('profile.complete.title') }}</h1>
        <p class="lead">{{ t('profile.complete.lead') }}</p>
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <mat-form-field>
            <mat-label>{{ t('profile.complete.phone') }}</mat-label>
            <input matInput type="tel" inputmode="tel" autocomplete="tel"
              placeholder="(514) 555-0142" formControlName="phone" />
            <mat-error>{{ t('profile.complete.hint') }}</mat-error>
          </mat-form-field>
          <button mat-flat-button type="submit" class="submit" [disabled]="busy()">
            {{ busy() ? t('common.saving') : t('profile.complete.submit') }}
          </button>
        </form>
      </div>
    </main>
  `,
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
  `],
})
export class CompleteProfileComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly busy = signal(false);

  readonly form: FormGroup = this.fb.group({
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
  });

  constructor() {
    void this.guard();
  }

  /** Si ya tiene teléfono, no hay nada que completar: sigue a la app. */
  private async guard(): Promise<void> {
    await this.auth.whenReady();
    if (!this.auth.needsProfileCompletion()) {
      await this.router.navigate(['/mapa']);
    }
  }

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    try {
      await this.auth.completeProfilePhone(this.form.getRawValue().phone);
      await this.router.navigate(['/mapa']);
    } finally {
      this.busy.set(false);
    }
  }
}
