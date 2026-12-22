import { Component, computed, effect, inject, input, signal } from '@angular/core';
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
import { MatTabsModule } from '@angular/material/tabs';
import { AuthService, rutaVolver } from '../../core/auth/auth.service';
import { AppHeaderComponent } from '../../core/layout/app-header.component';
import { PHONE_PATTERN } from '../../core/config/constants';

/**
 * Códigos de error de Supabase Auth con texto propio. Se reconocen por el código
 * (error.code), que es estable, no por el mensaje en inglés.
 */
const ERRORES_AUTH: Record<string, string> = {
  invalid_credentials: 'auth.errors.invalidCredentials',
  user_already_exists: 'auth.errors.alreadyRegistered',
  email_exists: 'auth.errors.alreadyRegistered',
  email_not_confirmed: 'auth.errors.emailNotConfirmed',
  weak_password: 'auth.errors.weakPassword',
  email_address_invalid: 'auth.errors.invalidEmail',
  over_request_rate_limit: 'auth.errors.rateLimit',
  over_email_send_rate_limit: 'auth.errors.rateLimit',
  user_banned: 'auth.errors.deactivated',
};

/** Lo mínimo que se lee de un AuthError. */
interface ErrorAuth {
  code?: string;
  name?: string;
  message: string;
}

@Component({
  selector: 'app-auth',
  standalone: true,
  imports: [
    ReactiveFormsModule, TranslocoDirective,
    MatButtonModule, MatFormFieldModule, MatInputModule, MatTabsModule,
    AppHeaderComponent,
  ],
  template: `
    <app-header />
    <div class="auth" *transloco="let t">
      <!-- Panel de marca, espresso: el mismo gesto que la banda de la landing.
           La marca y el idioma están en la barra común, encima. -->
      <aside class="side">
        <div class="side__txt">
          <span class="eyebrow">{{ t('landing.hero.eyebrow') }}</span>
          <p class="side__title">{{ t('landing.hero.title1') }} <em>{{ t('landing.hero.title2') }}</em></p>
          <p class="side__note">{{ t('auth.brand.note') }}</p>
        </div>
        <svg class="side__plan" viewBox="0 0 260 210" aria-hidden="true">
          <path d="M16 24h200v150H16zM128 24v94h88M128 150v24"/>
          <path class="door" d="M128 150a24 24 0 0 1 24 24"/>
          <path class="tk" d="M16 190h200M16 185v10M216 185v10M234 24v150M229 24h10M229 174h10"/>
          <text x="116" y="205">{{ t('auth.brand.width') }}</text>
          <text x="248" y="104" transform="rotate(90 248 104)">{{ t('auth.brand.length') }}</text>
        </svg>
      </aside>

      <main id="main" class="main">
        <div class="main__in">
          <div class="card box">
            <!-- Llega desde algo que exige sesión (publicar, contactar para alquilar). -->
            @if (destino()) { <p class="box__why">{{ t('auth.continue') }}</p> }
            <mat-tab-group
              [selectedIndex]="mode() === 'login' ? 0 : 1"
              (selectedIndexChange)="setMode($event === 0 ? 'login' : 'register')"
              [aria-label]="t('auth.tabs.aria')"
              animationDuration="180ms"
            >
              <mat-tab [label]="t('auth.tabs.login')">
                <form [formGroup]="loginForm" (ngSubmit)="submitLogin()" novalidate class="form">
                  <mat-form-field>
                    <mat-label>{{ t('auth.fields.email') }}</mat-label>
                    <input matInput type="email" autocomplete="email" autocapitalize="none"
                      autocorrect="off" spellcheck="false" formControlName="email" />
                    <mat-error>{{ t('auth.hints.email') }}</mat-error>
                  </mat-form-field>

                  <mat-form-field>
                    <mat-label>{{ t('auth.fields.password') }}</mat-label>
                    <input matInput [type]="showPass() ? 'text' : 'password'" autocomplete="current-password"
                      formControlName="password" />
                    <button mat-icon-button matSuffix type="button" (click)="showPass.set(!showPass())"
                      [attr.aria-label]="t('auth.fields.showPassword')" [attr.aria-pressed]="showPass()">
                      <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
                        @if (showPass()) {
                          <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.7 9.7 0 0 1 12 5c5 0 9 4.5 10 7a12.4 12.4 0 0 1-3.2 4.3M6.1 6.1C3.9 7.6 2.5 9.8 2 12c1 2.5 5 7 10 7 1.6 0 3.1-.5 4.4-1.2"/>
                        } @else {
                          <path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12Z"/><circle cx="12" cy="12" r="3"/>
                        }
                      </svg>
                    </button>
                    <mat-error>{{ t('auth.hints.password') }}</mat-error>
                  </mat-form-field>

                  <button mat-flat-button type="submit" class="submit" [disabled]="busy()">
                    {{ busy() ? t('auth.login.submitting') : t('auth.login.submit') }}
                  </button>
                </form>
              </mat-tab>

              <mat-tab [label]="t('auth.tabs.register')">
                <form [formGroup]="registerForm" (ngSubmit)="submitRegister()" novalidate class="form">
                  <div class="row2">
                    <mat-form-field>
                      <mat-label>{{ t('auth.fields.firstName') }}</mat-label>
                      <input matInput autocomplete="given-name" formControlName="firstName" />
                      <mat-error>{{ t('auth.hints.required') }}</mat-error>
                    </mat-form-field>
                    <mat-form-field>
                      <mat-label>{{ t('auth.fields.lastName') }}</mat-label>
                      <input matInput autocomplete="family-name" formControlName="lastName" />
                      <mat-error>{{ t('auth.hints.required') }}</mat-error>
                    </mat-form-field>
                  </div>
                  <mat-form-field>
                    <mat-label>{{ t('auth.fields.email') }}</mat-label>
                    <input matInput type="email" autocomplete="email" autocapitalize="none"
                      autocorrect="off" spellcheck="false" formControlName="email" />
                    <mat-error>{{ t('auth.hints.email') }}</mat-error>
                  </mat-form-field>
                  <mat-form-field>
                    <mat-label>{{ t('auth.fields.phone') }}</mat-label>
                    <input matInput type="tel" inputmode="tel" autocomplete="tel"
                      placeholder="(514) 555-0142" formControlName="phone" />
                    <mat-error>{{ t('auth.hints.phone') }}</mat-error>
                  </mat-form-field>
                  <mat-form-field>
                    <mat-label>{{ t('auth.fields.password') }}</mat-label>
                    <input matInput [type]="showPass() ? 'text' : 'password'" autocomplete="new-password"
                      formControlName="password" />
                    <button mat-icon-button matSuffix type="button" (click)="showPass.set(!showPass())"
                      [attr.aria-label]="t('auth.fields.showPassword')" [attr.aria-pressed]="showPass()">
                      <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12Z"/><circle cx="12" cy="12" r="3"/>
                      </svg>
                    </button>
                    <mat-hint>{{ t('auth.hints.passwordMin') }}</mat-hint>
                    <mat-error>{{ t('auth.hints.passwordMin') }}</mat-error>
                  </mat-form-field>

                  <button mat-flat-button type="submit" class="submit" [disabled]="busy()">
                    {{ busy() ? t('auth.register.submitting') : t('auth.register.submit') }}
                  </button>
                </form>
              </mat-tab>
            </mat-tab-group>

            <div class="or"><span>{{ t('common.or') }}</span></div>

            <button mat-stroked-button type="button" class="google" (click)="google()" [disabled]="busy()">
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/>
                <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/>
                <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z"/>
                <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.46 3.44 1.35l2.58-2.58C13.46.9 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/>
              </svg>
              {{ t('auth.google') }}
            </button>

            <!-- Regiones vivas: el contenedor existe siempre, solo cambia el texto.
                 Se guardan claves, no texto: el mensaje sigue al idioma. -->
            <div class="msg msg--error" role="alert">@if (errorKey(); as key) { {{ t(key) }} } @else if (errorText()) { {{ errorText() }} }</div>
            <div class="msg msg--ok" role="status">@if (noticeKey(); as key) { {{ t(key) }} }</div>
          </div>
        </div>
      </main>
    </div>
  `,
  styles: [`
    /* Bajo la barra común: ocupa el resto de la pantalla. */
    .auth { min-height: calc(100dvh - var(--top) - env(safe-area-inset-top, 0px)); display: grid; grid-template-rows: auto 1fr; }

    .side {
      display: flex; flex-direction: column; gap: 18px;
      padding: 18px var(--gutter) 22px;
      background: var(--espresso); color: var(--cream);
    }
    .side__txt { display: flex; flex-direction: column; gap: 10px; }
    .side .eyebrow { color: var(--bronze-l); }
    .side__title { font-family: var(--serif); font-size: clamp(26px, 6vw, 46px); font-weight: 500; line-height: 1.05; max-width: 16ch; }
    .side__title em { font-style: italic; color: var(--bronze-l); }
    .side__note { color: rgb(251 248 242 / 0.72); font-size: var(--fs-sm); max-width: 34ch; }
    .side__plan { display: none; width: min(320px, 100%); fill: none; stroke: var(--cream); stroke-width: 1.5; stroke-linecap: round; }
    .side__plan .door, .side__plan .tk { stroke: var(--bronze-l); }
    .side__plan .tk { stroke-width: 1; }
    .side__plan text { fill: rgb(251 248 242 / 0.7); stroke: none; font: 600 11px var(--font); text-anchor: middle; }

    .main { display: flex; justify-content: center; padding: 20px var(--gutter) calc(32px + env(safe-area-inset-bottom, 0px)); }
    .main__in { width: 100%; max-width: 440px; display: flex; flex-direction: column; gap: 14px; }
    .box { padding: 6px 22px 22px; display: flex; flex-direction: column; gap: 14px; }
    .box__why { padding-top: 16px; font-size: var(--fs-sm); color: var(--ink2); }

    .form { display: flex; flex-direction: column; gap: 6px; padding-top: 22px; }
    .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .submit, .google { width: 100%; height: 48px; }
    .submit { margin-top: 8px; }
    .google svg { margin-right: 10px; }

    .or { display: flex; align-items: center; gap: 12px; color: var(--ink3); font-size: var(--fs-xs); font-weight: 600; text-transform: uppercase; letter-spacing: .18em; }
    .or::before, .or::after { content: ''; flex: 1; height: 1px; background: var(--line); }

    @media (min-width: 900px) {
      .auth { grid-template-rows: none; grid-template-columns: minmax(380px, 1fr) 1.1fr; }
      .side { justify-content: space-between; padding: 40px clamp(32px, 5vw, 72px); }
      .side__plan { display: block; }
      .main { align-items: center; padding: 40px; }
    }
    @media (prefers-reduced-motion: no-preference) {
      .box { animation: rise 420ms var(--ease-out) both; }
      @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
    }
  `],
})
export class AuthComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /**
   * ?volver=: la página que pidió entrar (publicar, editar, contactar para
   * alquilar). Tras entrar se vuelve a ella; sin una ruta válida, a /mapa.
   */
  readonly volver = input<string>();
  readonly destino = computed(() => rutaVolver(this.volver()));

  readonly mode = signal<'login' | 'register'>('login');
  readonly busy = signal(false);
  readonly showPass = signal(false);

  // Claves de traducción, no texto ya traducido: el mensaje debe seguir al idioma.
  readonly errorKey = signal<string | null>(null);
  readonly noticeKey = signal<string | null>(null);
  /** Mensaje crudo de Supabase cuando no hay clave para él. */
  readonly errorText = signal<string | null>(null);

  constructor() {
    // Una cuenta desactivada que AuthService acaba de rechazar (al entrar, al
    // volver de Google o con la app abierta) llega aquí con su motivo.
    effect(
      () => {
        if (this.auth.cuentaDesactivada()) {
          this.errorText.set(null);
          this.errorKey.set('auth.errors.deactivated');
        }
      },
      { allowSignalWrites: true },
    );
  }

  readonly loginForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  readonly registerForm: FormGroup = this.fb.group({
    firstName: ['', [Validators.required]],
    lastName: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  setMode(m: 'login' | 'register'): void {
    if (m === this.mode()) return;
    this.mode.set(m);
    this.clearMessages();
  }

  async submitLogin(): Promise<void> {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }
    await this.run(async () => {
      const { email, password } = this.loginForm.getRawValue();
      const { data, error } = await this.auth.signInWithEmail(email, password);
      // El ban de Auth (user_banned): la contraseña es correcta, pero la cuenta
      // está desactivada. showError lo traduce como los demás códigos.
      if (error) return this.showError(error);
      // Segunda capa: un perfil inactivo cuyo ban faltara también se rechaza.
      await this.auth.loadProfile(data.user.id);
      if (this.auth.cuentaDesactivada()) return;
      await this.irAlDestino();
    });
  }

  async submitRegister(): Promise<void> {
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }
    await this.run(async () => {
      const v = this.registerForm.getRawValue();
      const { data, error } = await this.auth.signUpWithEmail({
        email: v.email,
        password: v.password,
        firstName: v.firstName,
        lastName: v.lastName,
        phone: v.phone,
      });
      if (error) return this.showError(error);

      if (data.session) {
        await this.irAlDestino();
      } else {
        this.mode.set('login');
        this.noticeKey.set('auth.register.confirmEmail');
      }
    });
  }

  async google(): Promise<void> {
    this.clearMessages();
    this.busy.set(true);
    const { error } = await this.auth.signInWithGoogle(this.destino());
    if (error) {
      this.showError(error);
      this.busy.set(false);
    }
    // Si no hay error, el navegador redirige a Google.
  }

  private async irAlDestino(): Promise<void> {
    // Descarta una vuelta guardada para Google que no llegó a usarse: aquí
    // manda el ?volver= de esta página.
    this.auth.tomarVolver();
    await this.router.navigateByUrl(this.destino() ?? '/mapa');
  }

  private async run(fn: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.clearMessages();
    try {
      await fn();
    } catch {
      this.errorKey.set('common.genericError');
    } finally {
      this.busy.set(false);
    }
  }

  private clearMessages(): void {
    this.auth.cuentaDesactivada.set(false);
    this.errorKey.set(null);
    this.errorText.set(null);
    this.noticeKey.set(null);
  }

  /**
   * Traduce un error de Auth por su código. Un fallo de red (AuthRetryableFetchError,
   * sin código) pide revisar la conexión. Lo que no se reconoce se muestra tal cual,
   * en inglés: es preferible a esconder la causa real tras un mensaje genérico.
   */
  private showError(error: ErrorAuth): void {
    const key =
      (error.code && ERRORES_AUTH[error.code]) ||
      (error.name === 'AuthRetryableFetchError' ? 'common.checkConnection' : null);
    this.errorKey.set(key);
    this.errorText.set(key ? null : error.message);
  }
}
