import { Component, OnInit, computed, inject, input, signal, viewChild, ChangeDetectionStrategy } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { AuthService } from '../../../core/auth/auth.service';
import { PropertyService, NewPropertyInput, canEditProperty } from '../property.service';
import { GeocodingService } from '../../../core/util/geocoding.service';
import {
  CA_PROVINCES,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
} from '../../../core/config/constants';
import {
  CaProvince,
  PropertyMedia,
  PropertyStatus,
  PropertyType,
} from '../../../core/models/database.types';
import { errorMessage } from '../../../core/util/errors';
import { PhotoPickerComponent } from '../shared/photo-picker.component';
import { AppHeaderComponent } from '../../../core/layout/app-header.component';
import { ConCambiosSinGuardar } from '../../../core/guards/cambios-sin-guardar.guard';
import { TranslocoDirective } from '@jsverse/transloco';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

@Component({
  selector: 'app-property-form',
  host: { '(window:beforeunload)': 'alCerrarPestana($event)' },
  imports: [
    ReactiveFormsModule, RouterLink, TranslocoDirective,
    MatButtonModule, MatCheckboxModule, MatChipsModule, MatFormFieldModule, MatInputModule, MatSelectModule,
    PhotoPickerComponent, AppHeaderComponent,
  ],
  template: `
    <ng-container *transloco="let t">
    <app-header />

    <main id="main" class="wrap page">
      @if (created(); as exp) {
        <!-- Éxito: el expediente como sello (lo generó la base, no Angular) -->
        <section class="card done">
          <span class="eyebrow">{{ t('property.form.success.eyebrow') }}</span>
          <h1>{{ t('property.form.success.title') }}</h1>
          <p class="exp tnum">{{ exp }}</p>
          <p class="lead">
            {{ t('property.form.success.lead') }}
            @if (scanRequested()) { {{ t('property.form.success.scanRequested') }} }
          </p>
          <div class="msg msg--error" role="alert">@if (photoError()) { {{ t('property.form.photoError') }} }</div>
          <div class="row">
            <a mat-flat-button routerLink="/propiedades">{{ t('property.form.success.seeAll') }}</a>
            <button mat-stroked-button type="button" (click)="reset()">{{ t('property.form.success.another') }}</button>
          </div>
        </section>
      } @else if (loadingProperty()) {
        <p class="state" role="status">{{ t('property.detail.loading') }}</p>
      } @else {
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <header class="pg-h">
            <div>
              <span class="eyebrow">{{ t(isEdit() ? 'property.form.state.expediente' : 'nav.publish') }}@if (isEdit()) { · <span class="tnum">{{ expediente() }}</span> }</span>
              <h1>{{ t(isEdit() ? 'property.form.editTitle' : 'property.form.title') }}</h1>
              <p>{{ t(isEdit() ? 'property.form.editLead' : 'property.form.lead') }}</p>
            </div>
          </header>

          @if (isEdit()) {
            <section class="card blk">
              <div class="blk__h"><h2>{{ t('property.form.state.title') }}</h2><p>{{ t('property.form.state.lead') }}</p></div>
              <div class="g2">
                <mat-form-field>
                  <mat-label>{{ t('property.form.state.expediente') }}</mat-label>
                  <input matInput class="tnum" [value]="expediente() ?? '—'" readonly />
                  <mat-hint>{{ t('property.form.state.expedienteNote') }}</mat-hint>
                </mat-form-field>
                <mat-form-field>
                  <mat-label>{{ t('property.form.state.status') }}</mat-label>
                  <mat-select formControlName="status">
                    @for (st of statuses; track st) { <mat-option [value]="st">{{ t('property.status.' + st) }}</mat-option> }
                  </mat-select>
                </mat-form-field>
              </div>
            </section>
          }

          <section class="card blk">
            <div class="blk__h"><h2>{{ t('property.form.contact.title') }}</h2><p>{{ t('property.form.contact.lead') }}</p></div>
            <div class="g2">
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.firstName') }}</mat-label>
                <input matInput formControlName="contact_first_name" autocomplete="given-name" required />
                <mat-error>{{ t(errorFor('contact_first_name') ?? 'property.form.errors.required') }}</mat-error>
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.lastName') }}</mat-label>
                <input matInput formControlName="contact_last_name" autocomplete="family-name" required />
                <mat-error>{{ t(errorFor('contact_last_name') ?? 'property.form.errors.required') }}</mat-error>
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.phone') }}</mat-label>
                <input matInput type="tel" inputmode="tel" autocomplete="tel" placeholder="(514) 555-0142"
                  formControlName="contact_phone" required />
                <mat-error>{{ t(errorFor('contact_phone') ?? 'property.form.errors.phone') }}</mat-error>
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.email') }}</mat-label>
                <input matInput formControlName="contact_email" />
                <mat-hint>{{ t('property.form.contact.emailNote') }}</mat-hint>
              </mat-form-field>
            </div>
          </section>

          <section class="card blk">
            <div class="blk__h"><h2 id="ty-h">{{ t('property.form.typeTitle') }}</h2></div>
            <mat-chip-listbox formControlName="property_type" aria-labelledby="ty-h" (change)="onType($event.value)">
              @for (type of types; track type.value) {
                <mat-chip-option [value]="type.value">{{ t(type.labelKey) }}</mat-chip-option>
              }
            </mat-chip-listbox>
          </section>

          <section class="card blk">
            <div class="blk__h"><h2>{{ t('property.form.details.title') }}</h2><p>{{ t('property.form.details.lead') }}</p></div>
            <mat-form-field>
              <mat-label>{{ t('property.form.fields.title') }}</mat-label>
              <input matInput [placeholder]="t('property.form.fields.titlePlaceholder')" formControlName="title" />
            </mat-form-field>
            <div class="g4">
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.price') }}</mat-label>
                <input matInput type="number" inputmode="numeric" min="0" formControlName="price" required />
                <span matTextSuffix>$</span>
                <mat-error>{{ t(errorFor('price') ?? 'property.form.errors.required') }}</mat-error>
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.bedrooms') }}</mat-label>
                <input matInput type="number" inputmode="numeric" min="0" formControlName="bedrooms" />
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.bathrooms') }}</mat-label>
                <input matInput type="number" inputmode="decimal" min="0" step="0.5" formControlName="bathrooms" />
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.area') }}</mat-label>
                <input matInput type="number" inputmode="decimal" min="0" formControlName="area" />
                <!-- Provisional: el escáner la recalcula como suma de las habitaciones.
                     Una vez medida, es del escaneo y no se edita aquí. -->
                <mat-hint>{{ t(areaMedida() ? 'property.form.fields.areaMeasured' : 'property.form.fields.areaNote') }}</mat-hint>
              </mat-form-field>
            </div>
            <mat-form-field>
              <mat-label>{{ t('property.form.fields.description') }}</mat-label>
              <textarea matInput rows="4" formControlName="description"></textarea>
            </mat-form-field>
          </section>

          <section class="card blk">
            <div class="blk__h"><h2>{{ t('property.form.location.title') }}</h2><p>{{ t('property.form.location.lead') }}</p></div>
            <div class="g-addr">
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.unit') }}</mat-label>
                <input matInput placeholder="5" formControlName="unit_number" />
                <mat-hint>{{ t('property.form.fields.unitNote') }}</mat-hint>
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.street') }}</mat-label>
                <input matInput placeholder="1240 Rue Rachel E" autocomplete="address-line1" formControlName="street" required />
                <mat-error>{{ t(errorFor('street') ?? 'property.form.errors.required') }}</mat-error>
              </mat-form-field>
            </div>
            <div class="g3">
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.city') }}</mat-label>
                <input matInput autocomplete="address-level2" formControlName="city" required />
                <mat-error>{{ t(errorFor('city') ?? 'property.form.errors.required') }}</mat-error>
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.province') }}</mat-label>
                <mat-select formControlName="province" required>
                  @for (pv of provinces; track pv.code) { <mat-option [value]="pv.code">{{ pv.code }} — {{ t(pv.labelKey) }}</mat-option> }
                </mat-select>
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.postalCode') }}</mat-label>
                <input matInput placeholder="H2J 2J5" autocomplete="postal-code" autocapitalize="characters"
                  formControlName="postal_code" required />
                <mat-error>{{ t(errorFor('postal_code') ?? 'property.form.errors.postalCode') }}</mat-error>
              </mat-form-field>
            </div>
            <mat-form-field>
              <mat-label>{{ t('property.form.fields.neighbourhood') }}</mat-label>
              <input matInput placeholder="Le Plateau-Mont-Royal" formControlName="neighbourhood" />
            </mat-form-field>
          </section>

          <section class="card blk">
            <div class="blk__h"><h2>{{ t('property.form.gps.title') }}</h2><p>{{ t('property.form.gps.lead') }}</p></div>
            <div class="g-gps">
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.latitude') }}</mat-label>
                <input matInput class="tnum" type="number" step="any" formControlName="latitude" />
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ t('property.form.fields.longitude') }}</mat-label>
                <input matInput class="tnum" type="number" step="any" formControlName="longitude" />
              </mat-form-field>
              <!-- Solo con botón: Nominatim admite 1 petición por segundo. -->
              <button mat-stroked-button type="button" class="gps-btn" (click)="locate()" [disabled]="geocoding()">
                {{ geocoding() ? t('property.form.gps.locating') : t('property.form.gps.locate') }}
              </button>
            </div>
            <!-- Región viva presente siempre: Nominatim tarda ~1 s. -->
            <p class="msg" role="status">@if (geoMsg(); as g) { {{ t(g.key, g.params) }} }</p>
          </section>

          <section class="card blk">
            <div class="blk__h">
              <h2>{{ t('property.form.photos.title') }}</h2>
              <p>{{ t(isEdit() ? 'property.form.photos.editLead' : 'property.form.photos.lead') }}</p>
            </div>
            <app-photo-picker [existing]="photos()" [disabled]="busy()" (existingRemove)="deletePhoto($event)" />
          </section>

          <!-- Escaneo 3D: solo al dar de alta. Es el diferenciador: señal pizarra. -->
          @if (!isEdit()) {
            <section class="scan">
              <mat-checkbox formControlName="request_scan">
                <strong>{{ t('property.form.scan.title') }}</strong>
                <span>{{ t('property.form.scan.lead') }}</span>
              </mat-checkbox>
            </section>
          }

          <!-- role=alert presente siempre: aparece al pulsar guardar, con el foco en el botón. -->
          <div class="msg msg--error" role="alert">@if (errorKey() || errorText()) { @if (errorKey(); as key) { {{ t(key) }} } @else { {{ errorText() }} } }</div>

          <div class="actions own-bar">
            <button mat-flat-button type="submit" [disabled]="busy()">
              @if (busy()) {
                @if (uploaded(); as u) { {{ t('property.form.uploading', { done: u.done, total: u.total }) }} }
                @else { {{ t(isEdit() ? 'common.saving' : 'property.form.submitting') }} }
              } @else {
                {{ t(isEdit() ? 'property.form.save' : 'property.form.submit') }}
              }
            </button>
            @if (isEdit()) {
              <a mat-button [routerLink]="['/propiedad', id()]">{{ t('common.cancel') }}</a>
            } @else {
              <a mat-button routerLink="/propiedades">{{ t('common.cancel') }}</a>
            }
          </div>
        </form>
      }
    </main>
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    .page { max-width: 820px; padding-bottom: var(--s6); }
    form { display: flex; flex-direction: column; gap: var(--s4); }
    .pg-h { padding-bottom: 0; }
    .state { color: var(--ink3); padding: var(--s7) 0; text-align: center; }

    /* Cada bloque es una tarjeta: seis decisiones, no una pared de campos. */
    .blk { padding: var(--s5); display: flex; flex-direction: column; gap: var(--s3); }
    .blk__h { margin-bottom: var(--s1); }
    .blk__h h2 { font-size: var(--fs-h3); }
    .blk__h p { margin-top: var(--s1); font-size: var(--fs-sm); color: var(--ink3); }
    .g2, .g3, .g4, .g-addr, .g-gps { display: grid; gap: var(--s3); }
    .gps-btn { height: 48px; }

    .scan {
      padding: var(--s4); border-radius: var(--r); background: var(--slate-soft);
      border: 1px solid rgb(79 107 133 / 0.35);
      --mat-checkbox-selected-icon-color: var(--slate-ink);
      --mat-checkbox-selected-focus-icon-color: var(--slate-ink);
      --mat-checkbox-selected-hover-icon-color: var(--slate-ink);
      --mat-checkbox-selected-pressed-icon-color: var(--slate-ink);
    }
    .scan strong { display: block; color: var(--ink); font-size: var(--fs-base); }
    .scan span { display: block; color: var(--ink2); font-size: var(--fs-sm); margin-top: 2px; }

    /* Acciones pegadas abajo: «publicar» no puede quedar al final del scroll. */
    .actions {
      position: sticky; bottom: 0; z-index: var(--z-sticky); display: flex; gap: var(--s3); align-items: center;
      padding: var(--s3) 0 calc(var(--s3) + env(safe-area-inset-bottom, 0px));
      background: linear-gradient(to top, var(--bg) 72%, transparent);
    }
    .actions button { height: 48px; padding-inline: 28px; }

    .done { padding: var(--s6) var(--s5); text-align: center; display: flex; flex-direction: column; align-items: center; gap: var(--s3); margin-top: var(--s5); }
    .done h1 { font-size: var(--fs-h1); font-weight: 500; }
    .exp { font-family: var(--serif); font-size: 30px; font-weight: 600; letter-spacing: 0.04em;
      padding: var(--s3) var(--s5); border-radius: var(--r); background: var(--espresso); color: var(--cream); }
    .done .lead { max-width: 46ch; color: var(--ink2); }
    .row { display: flex; gap: var(--s3); justify-content: center; flex-wrap: wrap; }

    @media (min-width: 640px) {
      .g2 { grid-template-columns: 1fr 1fr; }
      .g3 { grid-template-columns: 1.2fr 1.4fr 1fr; }
      .g4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
      .g-addr { grid-template-columns: 150px 1fr; }
      .g-gps { grid-template-columns: 1fr 1fr auto; align-items: start; }
    }
    @media (max-width: 639px) {
      .blk { padding: var(--s4); }
      .actions button { flex: 1; }
    }
  `],
})
export class PropertyFormComponent implements OnInit, ConCambiosSinGuardar {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly svc = inject(PropertyService);
  private readonly geo = inject(GeocodingService);
  private readonly router = inject(Router);

  readonly types = PROPERTY_TYPES;
  readonly provinces = CA_PROVINCES;
  readonly statuses = PROPERTY_STATUSES;

  /**
   * Id de la ruta /propiedad/:id/editar (withComponentInputBinding).
   * Vacío en /propiedades/nueva: es lo que distingue alta de edición.
   */
  readonly id = input<string | undefined>(undefined);
  readonly isEdit = computed(() => !!this.id());

  /**
   * Hay algo tecleado o fotos elegidas que no se han guardado. Mientras se guarda
   * (busy) no cuenta: al terminar, la edición navega a la ficha. Tras dar de alta
   * (created) tampoco: la pantalla de éxito ya no tiene nada pendiente.
   */
  hayCambiosSinGuardar(): boolean {
    if (this.busy() || this.created()) return false;
    return this.form.dirty || (this.picker()?.files().length ?? 0) > 0;
  }

  /** Cerrar o recargar la pestaña con cambios: el navegador pide confirmación. */
  alCerrarPestana(e: BeforeUnloadEvent): void {
    if (this.hayCambiosSinGuardar()) e.preventDefault();
  }

  private readonly picker = viewChild(PhotoPickerComponent);

  readonly busy = signal(false);
  readonly geocoding = signal(false);
  readonly created = signal<string | null>(null);   // número de expediente
  readonly scanRequested = signal(false);
  readonly loadingProperty = signal(false);
  readonly expediente = signal<string | null>(null);
  /** La propiedad tiene habitaciones medidas: su superficie es la suma del escaneo. */
  readonly areaMedida = signal(false);
  readonly photos = signal<PropertyMedia[]>([]);
  readonly uploaded = signal<{ done: number; total: number } | null>(null);
  readonly photoError = signal(false);

  // Claves de traducción, no texto: los mensajes deben seguir al idioma activo.
  readonly errorKey = signal<string | null>(null);
  /** Mensaje crudo de Supabase cuando no hay clave para él. */
  readonly errorText = signal<string | null>(null);
  readonly geoMsg = signal<{ key: string; params?: Record<string, unknown> } | null>(null);

  readonly form: FormGroup = this.fb.group({
    // Estado (solo se edita; al dar de alta se publica como 'disponible')
    status: ['disponible' as PropertyStatus, Validators.required],
    // Contacto
    contact_first_name: ['', Validators.required],
    contact_last_name: ['', Validators.required],
    contact_phone: ['', [Validators.required, Validators.pattern(/^[0-9+\-()\s]{7,}$/)]],
    contact_email: [{ value: '', disabled: true }],
    // Tipo
    property_type: ['apartamento' as PropertyType, Validators.required],
    // Detalles
    title: [''],
    description: [''],
    price: [null as number | null, [Validators.required, Validators.min(0)]],
    bedrooms: [null as number | null],
    bathrooms: [null as number | null],
    area: [null as number | null],
    // Localización
    unit_number: [''],
    street: ['', Validators.required],
    city: ['Montréal', Validators.required],
    province: ['QC' as CaProvince, Validators.required],
    postal_code: ['', [Validators.required, Validators.pattern(/^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/)]],
    neighbourhood: [''],
    // GPS
    latitude: [null as number | null],
    longitude: [null as number | null],
    // Escaneo
    request_scan: [true],
  });

  async ngOnInit(): Promise<void> {
    await this.auth.whenReady();

    const id = this.id();
    if (id) {
      await this.loadForEdit(id);
      return;
    }

    // Alta: el contacto se pre-llena con el perfil de quien publica.
    const p = this.auth.profile();
    if (p) {
      this.form.patchValue({
        contact_first_name: p.first_name,
        contact_last_name: p.last_name,
        contact_phone: p.phone,
        contact_email: p.email,
      });
    }
  }

  /**
   * Precarga la propiedad. Si el usuario no puede editarla, lo devuelve a la ficha:
   * es solo cortesía — quien de verdad lo impide es la política RLS del update.
   */
  private async loadForEdit(id: string): Promise<void> {
    this.loadingProperty.set(true);
    try {
      const p = await this.svc.getById(id);
      const userId = this.auth.session()?.user?.id ?? null;
      if (!p || !canEditProperty(p, userId, this.auth.role())) {
        await this.router.navigate(['/propiedad', id]);
        return;
      }

      this.expediente.set(p.expediente);
      this.photos.set(
        p.property_media
          .filter((m) => m.media_type === 'photo')
          .sort((a, b) => a.sort_order - b.sort_order),
      );

      this.form.patchValue({
        status: p.status,
        contact_first_name: p.contact_first_name,
        contact_last_name: p.contact_last_name,
        contact_phone: p.contact_phone,
        contact_email: p.contact_email,
        property_type: p.property_type,
        title: p.title,
        description: p.description,
        price: p.price,
        bedrooms: p.bedrooms,
        bathrooms: p.bathrooms,
        area: p.area,
        unit_number: p.unit_number,
        street: p.street,
        city: p.city,
        province: p.province,
        postal_code: p.postal_code,
        neighbourhood: p.neighbourhood,
        latitude: p.latitude,
        longitude: p.longitude,
      });
      // La superficie medida es la suma de las piezas (la mantiene la base): el dueño no la pisa.
      const medida = p.property_dimensions.length > 0;
      this.areaMedida.set(medida);
      if (medida) this.form.get('area')?.disable();
    } catch (e) {
      this.showError(e, 'property.form.error');
    } finally {
      this.loadingProperty.set(false);
    }
  }

  /** Borra una foto ya guardada (fila + archivo del bucket). */
  async deletePhoto(m: PropertyMedia): Promise<void> {
    try {
      await this.svc.deletePhoto(m);
      this.photos.update((rows) => rows.filter((p) => p.id !== m.id));
    } catch {
      this.errorKey.set('property.form.photoDeleteError');
    }
  }

  private lastType: PropertyType = 'apartamento';

  /** Un listbox de selección única deja desmarcar: el tipo es obligatorio, se restaura. */
  onType(value: PropertyType | null | undefined): void {
    if (value) this.lastType = value;
    else this.form.patchValue({ property_type: this.lastType });
  }

  bad(ctrl: string): boolean {
    const c = this.form.get(ctrl);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  /**
   * Clave del mensaje de error del campo, o null si es válido. El borde rojo por
   * sí solo no identifica el problema (WCAG 1.4.1: el color no puede ser el único
   * indicador; 3.3.1: el error debe describirse con texto).
   */
  errorFor(ctrl: string): string | null {
    const c = this.form.get(ctrl);
    if (!c || !c.errors || !(c.touched || c.dirty)) return null;
    if (c.errors['required']) return 'property.form.errors.required';
    if (c.errors['min']) return 'property.form.errors.min';
    if (ctrl === 'postal_code') return 'property.form.errors.postalCode';
    if (ctrl === 'contact_phone') return 'property.form.errors.phone';
    return 'property.form.errors.invalid';
  }

  /** Convierte la dirección escrita en coordenadas GPS. */
  async locate(): Promise<void> {
    const v = this.form.getRawValue();
    if (!v.street || !v.city || !v.postal_code) {
      this.geoMsg.set({ key: 'property.form.gps.incomplete' });
      return;
    }
    this.geocoding.set(true);
    this.geoMsg.set(null);
    try {
      const r = await this.geo.geocode({
        street: v.street,
        city: v.city,
        province: v.province,
        postalCode: v.postal_code,
      });
      if (r) {
        this.form.patchValue({ latitude: r.lat, longitude: r.lng });
        this.geoMsg.set({ key: 'property.form.gps.found', params: { place: r.displayName } });
      } else {
        this.geoMsg.set({ key: 'property.form.gps.notFound' });
      }
    } catch {
      this.geoMsg.set({ key: 'property.form.gps.failed' });
    } finally {
      this.geocoding.set(false);
    }
  }

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorKey.set('property.form.invalid');
      return;
    }
    const userId = this.auth.session()?.user?.id;
    if (!userId) return;

    this.busy.set(true);
    this.errorKey.set(null);
    this.errorText.set(null);
    try {
      const v = this.form.getRawValue();
      const input: NewPropertyInput = {
        property_type: v.property_type,
        // Al dar de alta se publica; al editar, el dueño decide (así la retira del mercado).
        status: this.isEdit() ? v.status : 'disponible',
        title: v.title || null,
        description: v.description || null,
        price: v.price,
        bedrooms: v.bedrooms,
        bathrooms: v.bathrooms,
        area: v.area,
        area_unit: 'm2',
        contact_first_name: v.contact_first_name,
        contact_last_name: v.contact_last_name,
        contact_phone: v.contact_phone,
        contact_email: v.contact_email,
        unit_number: v.unit_number || null,
        street: v.street,
        city: v.city,
        province: v.province,
        postal_code: v.postal_code.toUpperCase(),
        neighbourhood: v.neighbourhood || null,
        latitude: v.latitude,
        longitude: v.longitude,
      };

      const editId = this.id();
      if (editId) {
        // Con habitaciones medidas, la superficie no se envía: la mantiene el escaneo.
        const { area: _area, area_unit: _unidad, ...sinSuperficie } = input;
        await this.svc.update(editId, this.areaMedida() ? sinSuperficie : input);
        // Si fallan las fotos, no navegamos: el aviso debe verse donde está el usuario.
        if (!(await this.uploadNewPhotos(editId))) {
          this.errorKey.set('property.form.photoError');
          return;
        }
        await this.router.navigate(['/propiedad', editId]);
        return;
      }

      const property = await this.svc.create(input, userId);
      await this.uploadNewPhotos(property.id);

      if (v.request_scan) {
        await this.svc.requestScan(property.id, userId);
        this.scanRequested.set(true);
      }

      this.created.set(property.expediente);
    } catch (e) {
      this.showError(e, 'property.form.error');
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * Sube las fotos nuevas del selector. Van detrás de las que ya existen.
   * Devuelve false si fallaron: la propiedad ya se guardó, así que el aviso
   * es sobre las fotos, no sobre la propiedad.
   */
  private async uploadNewPhotos(propertyId: string): Promise<boolean> {
    const files = this.picker()?.files() ?? [];
    if (!files.length) return true;

    const startOrder = this.photos().reduce((max, p) => Math.max(max, p.sort_order + 1), 0);
    try {
      this.uploaded.set({ done: 0, total: files.length });
      await this.svc.uploadPhotos(propertyId, files, {
        startOrder,
        onProgress: (done, total) => this.uploaded.set({ done, total }),
      });
      this.picker()?.clear();
      return true;
    } catch {
      this.photoError.set(true);
      return false;
    } finally {
      this.uploaded.set(null);
    }
  }

  /** Con mensaje de Supabase se muestra tal cual; sin él, la clave genérica. */
  private showError(e: unknown, fallbackKey: string): void {
    const raw = errorMessage(e, '');
    this.errorKey.set(raw ? null : fallbackKey);
    this.errorText.set(raw || null);
  }

  reset(): void {
    this.created.set(null);
    this.scanRequested.set(false);
    this.geoMsg.set(null);
    this.photoError.set(false);
    this.uploaded.set(null);
    this.errorKey.set(null);
    this.errorText.set(null);
    this.form.reset({
      property_type: 'apartamento',
      city: 'Montréal',
      province: 'QC',
      request_scan: true,
    });
    void this.ngOnInit();
  }
}
