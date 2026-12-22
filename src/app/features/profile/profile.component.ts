import {
  Component, DestroyRef, ElementRef, Injector, afterNextRender, effect, inject, signal, viewChild,
  ChangeDetectionStrategy
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  FormGroupDirective,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '../../core/auth/auth.service';
import {
  AVATAR_ACCEPT,
  AVATAR_MAX_INPUT_BYTES,
  AVATAR_MIME_TYPES,
  AVATAR_SIZE,
  PHONE_PATTERN,
} from '../../core/config/constants';
import { LANGUAGES, LanguageService } from '../../core/i18n/language.service';
import { AppHeaderComponent } from '../../core/layout/app-header.component';
import { AvatarComponent } from '../../core/layout/avatar.component';
import { AppLanguage } from '../../core/models/database.types';
import { errorMessage } from '../../core/util/errors';
import { formatDate } from '../../core/util/format';
import { PerfilService } from './perfil.service';
import { recortarAvatar } from '../../core/util/fotos-perfil.service';

/** Códigos de Auth con texto propio al cambiar la contraseña. */
const ERRORES_PASSWORD: Record<string, string> = {
  invalid_credentials: 'profile.password.errors.current',
  same_password: 'profile.password.errors.same',
  weak_password: 'auth.errors.weakPassword',
  reauthentication_needed: 'profile.password.errors.reauth',
};

/** La confirmación debe repetir la nueva contraseña. */
function repiteNueva(c: AbstractControl): ValidationErrors | null {
  const nueva = c.parent?.get('nueva')?.value;
  return c.value && nueva && c.value !== nueva ? { distinta: true } : null;
}

/**
 * Mi perfil: cada usuario edita sus propios datos, su foto y su contraseña.
 *
 * - Foto: se guarda al elegirla (escritura sin botón de confirmar), así que el
 *   éxito y el fallo se anuncian con una notificación.
 * - Datos y contraseña: formularios con su botón; los errores se quedan en una
 *   región role=alert que existe siempre, el éxito se confirma con notificación.
 * - Idioma: el mismo LanguageService que el selector de la cabecera, aplicado al
 *   instante; los dos muestran siempre el mismo valor.
 * - El correo de acceso vive en Auth y solo lo cambia la administración.
 */
@Component({
  selector: 'app-profile',
  imports: [
    ReactiveFormsModule, TranslocoDirective, AppHeaderComponent, AvatarComponent,
    MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, MatProgressBarModule,
    MatSelectModule,
  ],
  template: `
    <ng-container *transloco="let t">
    <app-header />

    <main id="main" class="wrap page">
      <header class="pg-h">
        <div>
          <span class="eyebrow">{{ t('nav.account') }}</span>
          <h1>{{ t('profile.title') }}</h1>
          <p>{{ t('profile.lead') }}</p>
        </div>
      </header>

      @if (auth.profile(); as p) {
        <div class="cols">
          <!-- Identidad y foto -->
          <section class="card ident" aria-labelledby="h-foto">
            <div class="card__b foto">
              <app-avatar class="foto__av" [perfil]="p" [size]="128" />
              <div class="foto__t">
                <h2 id="h-foto" class="who">{{ p.first_name }} {{ p.last_name }}</h2>
                <span class="chip chip--nodot">{{ t('roles.' + p.role) }}</span>
              </div>

              <input #archivo type="file" class="sr-only" tabindex="-1" aria-hidden="true"
                [accept]="accept" (change)="elegida($event)" />
              <div class="foto__acts">
                <button #btnFoto mat-stroked-button type="button" [disabled]="!!fotoOcupada()" (click)="archivo.click()">
                  <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>
                  {{ fotoOcupada() === 'subir' ? t('profile.photo.uploading')
                     : t(p.avatar_path || p.provider_avatar_url ? 'profile.photo.change' : 'profile.photo.add') }}
                </button>
                @if (p.avatar_path) {
                  <button mat-button type="button" [disabled]="!!fotoOcupada()" (click)="quitarFoto()">
                    {{ fotoOcupada() === 'quitar' ? t('profile.photo.removing')
                       : t(p.provider_avatar_url ? 'profile.photo.useGoogle' : 'profile.photo.remove') }}
                  </button>
                }
              </div>
              @if (fotoOcupada()) {
                <mat-progress-bar mode="indeterminate" class="foto__bar"
                  [attr.aria-label]="t(fotoOcupada() === 'subir' ? 'profile.photo.uploading' : 'profile.photo.removing')" />
              }
              <p class="note">
                @if (!p.avatar_path && p.provider_avatar_url) { {{ t('profile.photo.fromGoogle') }} }
                {{ t('profile.photo.hint') }}
              </p>

              <dl class="dl">
                <div><dt>{{ t('profile.info.email') }}</dt><dd>{{ p.email }}</dd></div>
                <div><dt>{{ t('profile.info.since') }}</dt><dd>{{ fecha(p.created_at) }}</dd></div>
              </dl>
              <p class="note">{{ t('profile.info.emailNote') }}</p>
            </div>
          </section>

          <div class="col">
            <!-- Datos -->
            <section class="card" aria-labelledby="h-datos">
              <div class="card__h"><h2 id="h-datos">{{ t('profile.info.title') }}</h2></div>
              <form id="f-datos" class="card__b" [formGroup]="datos" (ngSubmit)="guardarDatos()" novalidate>
                <div class="campos campos--2">
                  <mat-form-field>
                    <mat-label>{{ t('auth.fields.firstName') }}</mat-label>
                    <input matInput formControlName="first_name" autocomplete="given-name" maxlength="120" />
                    <mat-error>{{ t('auth.hints.required') }}</mat-error>
                  </mat-form-field>
                  <mat-form-field>
                    <mat-label>{{ t('auth.fields.lastName') }}</mat-label>
                    <input matInput formControlName="last_name" autocomplete="family-name" maxlength="120" />
                    <mat-error>{{ t('auth.hints.required') }}</mat-error>
                  </mat-form-field>
                  <mat-form-field class="full">
                    <mat-label>{{ t('auth.fields.phone') }}</mat-label>
                    <input matInput type="tel" inputmode="tel" autocomplete="tel" maxlength="40"
                      placeholder="(514) 555-0142" formControlName="phone" />
                    <mat-error>{{ t('auth.hints.phone') }}</mat-error>
                  </mat-form-field>
                </div>

                <div role="alert">
                  @if (datosErrorKey() || datosErrorText()) {
                    <p class="msg msg--error">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                        aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>
                      <span>{{ datosErrorText() || t(datosErrorKey()!) }}</span>
                    </p>
                  }
                </div>

                <div class="acts">
                  <button mat-flat-button type="submit" [disabled]="guardando() || datos.pristine">
                    {{ guardando() ? t('common.saving') : t('profile.info.save') }}
                  </button>
                </div>
              </form>
            </section>

            <!-- Preferencias -->
            <section class="card" aria-labelledby="h-prefs">
              <div class="card__h"><h2 id="h-prefs">{{ t('profile.prefs.title') }}</h2></div>
              <div class="card__b">
                <mat-form-field class="lang">
                  <mat-label>{{ t('profile.prefs.language') }}</mat-label>
                  <mat-select [value]="language.lang()" (selectionChange)="cambiarIdioma($event.value)">
                    @for (l of idiomas; track l) {
                      <mat-option [value]="l">{{ t('common.languages.' + l) }}</mat-option>
                    }
                  </mat-select>
                  <mat-hint>{{ t('profile.prefs.languageHint') }}</mat-hint>
                </mat-form-field>
              </div>
            </section>

            <!-- Contraseña -->
            <section class="card" aria-labelledby="h-pass">
              <div class="card__h"><h2 id="h-pass">{{ t('profile.password.title') }}</h2></div>
              <form id="f-pass" class="card__b" [formGroup]="pass" #fdPass="ngForm" (ngSubmit)="cambiarPassword(fdPass)" novalidate>
                <p class="lead">{{ t(conPassword ? 'profile.password.lead' : 'profile.password.leadGoogle') }}</p>
                <!-- Para los gestores de contraseñas: a qué cuenta pertenece. -->
                <input type="email" class="sr-only" tabindex="-1" aria-hidden="true" autocomplete="username"
                  [value]="p.email" readonly />
                <div class="campos campos--pass">
                  @if (conPassword) {
                    <mat-form-field>
                      <mat-label>{{ t('profile.password.current') }}</mat-label>
                      <input matInput [type]="verPass() ? 'text' : 'password'" autocomplete="current-password"
                        formControlName="actual" />
                      <mat-error>{{ t('auth.hints.required') }}</mat-error>
                    </mat-form-field>
                  }
                  <mat-form-field>
                    <mat-label>{{ t('profile.password.new') }}</mat-label>
                    <input matInput [type]="verPass() ? 'text' : 'password'" autocomplete="new-password"
                      formControlName="nueva" />
                    <mat-hint>{{ t('auth.hints.passwordMin') }}</mat-hint>
                    <mat-error>{{ t('auth.hints.passwordMin') }}</mat-error>
                  </mat-form-field>
                  <mat-form-field>
                    <mat-label>{{ t('profile.password.confirm') }}</mat-label>
                    <input matInput [type]="verPass() ? 'text' : 'password'" autocomplete="new-password"
                      formControlName="confirmar" />
                    <mat-error>{{ t(pass.controls.confirmar.hasError('distinta') ? 'profile.password.mismatch' : 'auth.hints.required') }}</mat-error>
                  </mat-form-field>
                </div>
                <mat-checkbox class="ver" [checked]="verPass()" (change)="verPass.set($event.checked)">
                  {{ t('profile.password.show') }}
                </mat-checkbox>

                <div role="alert">
                  @if (passErrorKey() || passErrorText()) {
                    <p class="msg msg--error">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                        aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>
                      <span>{{ passErrorText() || t(passErrorKey()!) }}</span>
                    </p>
                  }
                </div>

                <div class="acts">
                  <button mat-flat-button type="submit" [disabled]="cambiandoPass()">
                    {{ cambiandoPass() ? t('common.saving')
                       : t(conPassword ? 'profile.password.submit' : 'profile.password.submitSet') }}
                  </button>
                </div>
              </form>
            </section>
          </div>
        </div>
      } @else {
        <p class="msg" role="status">{{ t('common.loading') }}</p>
      }
    </main>
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    .page { padding-bottom: var(--s7); }
    .cols { display: grid; gap: var(--s4); align-items: start; max-width: 1080px; }
    .col { display: grid; gap: var(--s4); min-width: 0; }
    @media (min-width: 960px) {
      .cols { grid-template-columns: 320px minmax(0, 1fr); }
      .ident { position: sticky; top: calc(var(--top) + var(--s4)); }
    }

    .foto { display: flex; flex-direction: column; align-items: center; gap: var(--s3); text-align: center; padding-top: var(--s5); }
    .foto__t { display: flex; flex-direction: column; align-items: center; gap: var(--s2); }
    .who { font-size: var(--fs-h2); font-weight: 600; line-height: 1.1; overflow-wrap: anywhere; }
    .foto__acts { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--s2); }
    .foto__acts .i { width: 18px; height: 18px; margin-right: 6px; }
    .foto__bar { width: 100%; max-width: 220px; }

    /* Columna estrecha: etiqueta encima del valor, para que el correo no se parta. */
    .dl { align-self: stretch; display: grid; margin: var(--s2) 0 0; border-top: 1px solid var(--line); text-align: left; }
    .dl div { display: grid; gap: 2px; padding: 10px 0; border-bottom: 1px solid var(--line); }
    .dl dt { color: var(--ink3); font-size: var(--fs-xs); }
    .dl dd { margin: 0; color: var(--ink); font-weight: 600; overflow-wrap: anywhere; }
    .note { font-size: var(--fs-xs); color: var(--ink3); line-height: 1.45; }
    .ident .note:last-child { align-self: stretch; text-align: left; }

    /* Márgenes y no gap: la región role=alert vacía no debe sumar un hueco. */
    .lead { color: var(--ink2); font-size: var(--fs-sm); line-height: 1.5; margin-bottom: var(--s4); }
    .campos { display: grid; gap: var(--s4) var(--s3); }
    @media (min-width: 600px) {
      .campos--2 { grid-template-columns: 1fr 1fr; }
      .campos--2 .full { grid-column: 1 / -1; }
    }
    /* Contraseñas en una columna: etiquetas largas y un solo recorrido. */
    .campos--pass { max-width: 480px; }
    mat-form-field { width: 100%; }
    .lang { max-width: 360px; }
    .ver { display: block; margin-top: var(--s2); margin-left: -8px; }
    [role=alert] .msg { margin-top: var(--s4); }
    .acts { display: flex; justify-content: flex-end; margin-top: var(--s4); }
    @media (max-width: 599px) {
      .acts button { width: 100%; }
    }
  `],
})
export class ProfileComponent {
  readonly auth = inject(AuthService);
  readonly language = inject(LanguageService);
  private readonly perfil = inject(PerfilService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly snack = inject(MatSnackBar);
  private readonly i18n = inject(TranslocoService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly btnFoto = viewChild<string, ElementRef<HTMLButtonElement>>('btnFoto', { read: ElementRef });

  readonly accept = AVATAR_ACCEPT;
  readonly idiomas: AppLanguage[] = LANGUAGES;
  /** Fijo durante la visita: el proveedor de la cuenta no cambia aquí. */
  readonly conPassword = this.perfil.tienePassword();

  readonly fotoOcupada = signal<'subir' | 'quitar' | null>(null);
  readonly guardando = signal(false);
  readonly datosErrorKey = signal<string | null>(null);
  readonly datosErrorText = signal<string | null>(null);
  readonly cambiandoPass = signal(false);
  readonly passErrorKey = signal<string | null>(null);
  readonly passErrorText = signal<string | null>(null);
  readonly verPass = signal(false);

  readonly datos = this.fb.group({
    first_name: ['', [Validators.required, Validators.maxLength(120)]],
    last_name: ['', [Validators.required, Validators.maxLength(120)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN), Validators.maxLength(40)]],
  });

  readonly pass = this.fb.group({
    actual: ['', this.conPassword ? [Validators.required] : []],
    nueva: ['', [Validators.required, Validators.minLength(8)]],
    confirmar: ['', [Validators.required, repiteNueva]],
  });

  constructor() {
    // Carga el formulario con el perfil y lo sigue mientras no haya cambios sin
    // guardar (p. ej. el perfil se recarga al volver a la pestaña).
    effect(() => {
      const p = this.auth.profile();
      if (!p || this.datos.dirty) return;
      this.datos.reset({ first_name: p.first_name, last_name: p.last_name, phone: p.phone ?? '' });
    });

    this.pass.controls.nueva.valueChanges
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.pass.controls.confirmar.updateValueAndValidity({ emitEvent: false }));
  }

  fecha(iso: string): string {
    return formatDate(iso);
  }

  // --- Foto ---

  async elegida(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = ''; // permite volver a elegir el mismo archivo
    if (!archivo) return;

    if (!AVATAR_MIME_TYPES.includes(archivo.type)) return this.falloFoto(null, 'profile.photo.errors.type');
    if (archivo.size > AVATAR_MAX_INPUT_BYTES) return this.falloFoto(null, 'profile.photo.errors.size');

    this.fotoOcupada.set('subir');
    try {
      let jpeg: Blob;
      try {
        jpeg = await recortarAvatar(archivo, AVATAR_SIZE);
      } catch {
        return this.falloFoto(null, 'profile.photo.errors.read');
      }
      await this.perfil.cambiarFoto(jpeg);
      this.acuse('profile.photo.saved');
    } catch (e) {
      this.falloFoto(e, 'profile.photo.errors.save');
    } finally {
      this.fotoOcupada.set(null);
      this.reenfocarFoto();
    }
  }

  /** Quita la foto propia: vuelve la de Google si la hay, si no las iniciales. */
  async quitarFoto(): Promise<void> {
    const vuelveGoogle = !!this.auth.profile()?.provider_avatar_url;
    this.fotoOcupada.set('quitar');
    try {
      await this.perfil.quitarFoto();
      this.acuse(vuelveGoogle ? 'profile.photo.googleRestored' : 'profile.photo.removed');
    } catch (e) {
      this.falloFoto(e, 'profile.photo.errors.save');
    } finally {
      this.fotoOcupada.set(null);
      this.reenfocarFoto();
    }
  }

  /**
   * El botón pulsado se desactiva mientras dura la operación («Retirer» incluso
   * desaparece), y el foco se perdería: vuelve al botón principal de la foto.
   */
  private reenfocarFoto(): void {
    afterNextRender(() => this.btnFoto()?.nativeElement.focus(), { injector: this.injector });
  }

  // --- Datos ---

  async guardarDatos(): Promise<void> {
    if (this.datos.invalid) {
      this.datos.markAllAsTouched();
      this.enfocarPrimerError('f-datos');
      return;
    }
    this.datosErrorKey.set(null);
    this.datosErrorText.set(null);
    this.guardando.set(true);
    const v = this.datos.getRawValue();
    try {
      await this.perfil.guardarDatos({
        first_name: v.first_name.trim(),
        last_name: v.last_name.trim(),
        phone: v.phone.trim(),
      });
      const p = this.auth.profile();
      if (p) this.datos.reset({ first_name: p.first_name, last_name: p.last_name, phone: p.phone ?? '' });
      this.acuse('profile.info.saved');
    } catch (e) {
      const raw = errorMessage(e, '');
      this.datosErrorKey.set(raw ? null : 'profile.info.errors.save');
      this.datosErrorText.set(raw || null);
    } finally {
      this.guardando.set(false);
    }
  }

  // --- Idioma ---

  cambiarIdioma(lang: AppLanguage): void {
    this.language.set(lang);
  }

  // --- Contraseña ---

  async cambiarPassword(fd: FormGroupDirective): Promise<void> {
    if (this.pass.invalid) {
      this.pass.markAllAsTouched();
      this.enfocarPrimerError('f-pass');
      return;
    }
    this.passErrorKey.set(null);
    this.passErrorText.set(null);
    this.cambiandoPass.set(true);
    const v = this.pass.getRawValue();
    try {
      await this.perfil.cambiarPassword(v.nueva, this.conPassword ? v.actual : null);
      fd.resetForm({ actual: '', nueva: '', confirmar: '' });
      this.verPass.set(false);
      this.acuse('profile.password.saved');
    } catch (e) {
      const code = (e as { code?: string } | null)?.code ?? '';
      const key = ERRORES_PASSWORD[code];
      const raw = key ? '' : errorMessage(e, '');
      this.passErrorKey.set(key ?? (raw ? null : 'profile.password.errors.save'));
      this.passErrorText.set(raw || null);
    } finally {
      this.cambiandoPass.set(false);
    }
  }

  // --- Comunes ---

  private enfocarPrimerError(formId: string): void {
    this.host.nativeElement.querySelector<HTMLElement>(`#${formId} input.ng-invalid`)?.focus();
  }

  /** Acuse de una escritura: la notificación lo anuncia por su propia región viva. */
  private acuse(key: string): void {
    this.snack.open(this.i18n.translate(key));
  }

  /** Fallo de la foto (guardado al instante): aviso urgente y algo más largo. */
  private falloFoto(e: unknown, fallbackKey: string): void {
    const raw = e ? errorMessage(e, '') : '';
    this.snack.open(raw || this.i18n.translate(fallbackKey), this.i18n.translate('common.close'), {
      panelClass: 'snack--error',
      politeness: 'assertive',
      duration: 8000,
    });
  }
}
