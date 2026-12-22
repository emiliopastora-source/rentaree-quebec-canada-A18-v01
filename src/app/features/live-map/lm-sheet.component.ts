import { Component, computed, inject, input, output, signal, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { MatButtonModule } from '@angular/material/button';
import { AuthService } from '../../core/auth/auth.service';
import { propertyTypeKey } from '../../core/config/constants';
import { PropertyStatus } from '../../core/models/database.types';
import { buildAddress, formatCAD, formatNumber } from '../../core/util/format';
import {
  PropertyCard,
  PropertyDetail,
  PropertyService,
  canEditProperty,
} from '../properties/property.service';
import { matterportThumb, measuredRooms, photoPaths, tourEmbed } from '../properties/shared/property-media';

const CHIP: Record<PropertyStatus, string> = {
  disponible: 'chip chip--ok',
  borrador: 'chip chip--warn',
  alquilada: 'chip',
  inactiva: 'chip',
};

/**
 * Ficha de la propiedad elegida en la carte vivante ("fiche bien" de la
 * referencia): galería, referencia y tipo, nombre en serif, precio en bronce,
 * cifras bajo filetes y el botón que lleva a la ficha completa. Las
 * habitaciones medidas llegan aparte (getById) y van en pizarra: son lo
 * verificado.
 */
@Component({
  selector: 'app-lm-sheet',
  imports: [RouterLink, TranslocoDirective, MatButtonModule],
  template: `
    @if (property(); as p) {
      <section class="sh" aria-labelledby="lm-sh-t" *transloco="let t">
        <div class="gal">
          @if (imagen(); as src) {
            <img class="gal__main" [src]="src" alt="" decoding="async" />
          } @else {
            <span class="gal__main gal__ph" aria-hidden="true">
              <svg viewBox="0 0 120 90" fill="none" stroke="currentColor" stroke-width="1.2">
                <rect x="14" y="14" width="92" height="62"/><path d="M66 14v34h40"/>
              </svg>
            </span>
          }
          <span class="gal__st" [class]="chip(p.status)">{{ t('property.status.' + p.status) }}</span>
          <button type="button" class="gal__x tap-44" (click)="cerrar.emit()" [attr.aria-label]="t('common.close')">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
          @if (fotos().length > 1) {
            <div class="gal__th">
              @for (f of fotos().slice(0, 4); track f; let i = $index) {
                <button type="button" [class.on]="i === indice()" [attr.aria-pressed]="i === indice()"
                  [attr.aria-label]="t('property.detail.goToPhoto', { n: i + 1 })" (click)="verFoto(i)">
                  <img [src]="f" alt="" loading="lazy" decoding="async" />
                </button>
              }
            </div>
          }
        </div>

        <div class="b">
          <span class="ref">{{ p.expediente }} · {{ t(tipo()) }}</span>
          <h2 id="lm-sh-t">{{ p.title || p.street }}</h2>
          <p class="addr">{{ direccion() }}</p>
          <p class="price tnum">{{ precio() }}<small>{{ t('property.perMonth') }}</small></p>

          <dl class="specs">
            <div><dt>{{ t('property.detail.facts.bedrooms') }}</dt><dd class="tnum">{{ p.bedrooms ?? '—' }}</dd></div>
            <div><dt>{{ t('property.detail.facts.bathrooms') }}</dt><dd class="tnum">{{ p.bathrooms ?? '—' }}</dd></div>
            <div [class.medida]="habitaciones() > 0">
              <dt>{{ t('property.detail.facts.area') }}</dt><dd class="tnum">{{ superficie() }}</dd>
            </div>
            @if (habitaciones() > 0) {
              <div class="medida"><dt>{{ t('liveMap.sheet.rooms') }}</dt><dd class="tnum">{{ habitaciones() }}</dd></div>
            }
          </dl>

          @if (tieneTour() || habitaciones() > 0) {
            <p class="trusts">
              @if (tieneTour()) {
                <span class="trust">
                  <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5"/><path d="M12 12v10"/></svg>
                  {{ t('property.card.badge3d') }}
                </span>
              }
              @if (habitaciones() > 0) {
                <span class="trust">{{ t(habitaciones() === 1 ? 'property.card.measuredOne' : 'property.card.measured', { count: habitaciones() }) }}</span>
              }
            </p>
          }

          <div class="act">
            <a mat-flat-button [routerLink]="['/propiedad', p.id]">{{ t('liveMap.sheet.open') }}</a>
            @if (puedeEditar()) {
              <a mat-stroked-button [routerLink]="['/propiedad', p.id, 'editar']">{{ t('property.card.edit') }}</a>
            }
          </div>

          @if (habitaciones() > 0) {
            <div class="sec">
              <h3 class="lb lb--3d">{{ t('property.detail.dimensions.title') }}</h3>
              @if (dims(); as ds) {
                <ul class="rooms">
                  @for (d of ds; track d.id) {
                    <li>
                      <span>{{ d.room_name }}</span>
                      <span class="tnum mid">{{ medidas(d.width, d.length) }}</span>
                      <b class="tnum">{{ area(d.area) }}</b>
                    </li>
                  }
                </ul>
              } @else {
                <p class="note">{{ t('common.loading') }}</p>
              }
            </div>
          }

          @if (p.description) {
            <div class="sec">
              <h3 class="lb">{{ t('property.detail.description') }}</h3>
              <p class="desc">{{ p.description }}</p>
            </div>
          }

          <!-- El contacto (el paso para alquilar) solo llega con sesión. -->
          <div class="sec">
            <h3 class="lb">{{ t('property.detail.contact.title') }}</h3>
            @if (auth.isAuthenticated()) {
              <p class="kv"><span>{{ p.contact_first_name }} {{ p.contact_last_name }}</span></p>
              @if (p.contact_phone) {
                <p class="kv"><span>{{ t('property.detail.contact.call') }}</span><a class="tnum" [href]="'tel:' + p.contact_phone">{{ p.contact_phone }}</a></p>
              }
              @if (p.contact_email) {
                <p class="kv"><span>{{ t('property.detail.contact.email') }}</span><a [href]="'mailto:' + p.contact_email">{{ p.contact_email }}</a></p>
              }
            } @else {
              <p class="note">{{ t('property.detail.contact.signInLead') }}</p>
              <a mat-stroked-button class="entrar" routerLink="/auth" [queryParams]="{ volver: '/propiedad/' + p.id }">{{ t('property.detail.contact.signIn') }}</a>
            }
          </div>
        </div>
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    .sh {
      height: 100%; overflow: auto; overscroll-behavior: contain; border-radius: 20px;
      background: color-mix(in srgb, var(--cream) 97%, transparent);
      border: 1px solid color-mix(in srgb, var(--sand2) 45%, transparent);
      box-shadow: var(--shadow-float);
      transition: transform var(--dur-slow) var(--ease-drawer), opacity var(--dur) ease;
    }
    @starting-style { .sh { transform: translateX(32px); opacity: 0; } }

    .gal { position: relative; }
    .gal__main { display: block; width: 100%; height: 210px; object-fit: cover; background: var(--linen2); }
    .gal__ph { display: grid; place-items: center; color: var(--oak); }
    .gal__ph svg { width: 120px; }
    .gal__st { position: absolute; left: 12px; top: 12px; }
    .gal__x {
      position: absolute; top: 10px; right: 10px; display: grid; place-items: center;
      width: 32px; height: 32px; border: 0; border-radius: var(--pill); cursor: pointer;
      background: var(--scrim); color: var(--ink);
      transition: transform var(--dur-press) var(--ease-out);
    }
    .gal__x:active { transform: scale(0.94); }
    .gal__th { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; padding: 4px; }
    .gal__th button { padding: 0; border: 0; border-radius: 4px; overflow: hidden; cursor: pointer; opacity: 0.7; background: none; }
    .gal__th button.on { opacity: 1; box-shadow: 0 0 0 2px var(--bronze); }
    .gal__th img { display: block; width: 100%; height: 52px; object-fit: cover; }

    .b { padding: 14px 20px 22px; }
    .ref { font-size: var(--fs-micro); letter-spacing: 0.2em; text-transform: uppercase; color: var(--ink3); font-weight: 700; }
    h2 { font-family: var(--serif); font-size: 31px; font-weight: 600; line-height: 1.05; margin-top: 4px; }
    .addr { font-size: 12px; color: var(--ink3); margin-top: 4px; }
    .price { font-family: var(--serif); font-size: 25px; color: var(--bronze-d); margin-top: 8px; }
    .price small { font-family: var(--font); font-size: 11.5px; color: var(--ink3); margin-left: 2px; }

    .specs { display: flex; margin: 14px 0 10px; border-block: 1px solid var(--line); }
    .specs div { flex: 1; padding: 9px 4px; text-align: center; border-right: 1px solid var(--line); min-width: 0; }
    .specs div:last-child { border-right: 0; }
    .specs dt { font-size: 9.5px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink3); font-weight: 700; }
    .specs dd { margin: 0; font-family: var(--serif); font-size: 20px; font-weight: 600; color: var(--ink); }
    .specs div { display: flex; flex-direction: column-reverse; }
    .specs .medida dd, .specs .medida dt { color: var(--slate-ink); }

    .trusts { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
    .act { display: flex; gap: 8px; margin-bottom: 4px; }
    .act a:first-child { flex: 1; }

    .sec { padding: 12px 0; border-bottom: 1px solid var(--line); }
    .sec:last-child { border-bottom: 0; }
    .lb { font-family: var(--font); font-size: 9.5px; letter-spacing: 0.2em; text-transform: uppercase; color: var(--ink3); font-weight: 700; margin-bottom: 8px; }
    .lb--3d { color: var(--slate-ink); }
    .rooms { list-style: none; margin: 0; padding: 0; }
    .rooms li { display: flex; gap: 10px; font-size: 12px; padding: 4px 0; }
    .rooms li span:first-child { flex: 1; min-width: 0; }
    .rooms .mid { color: var(--ink3); }
    .rooms b { color: var(--slate-ink); font-weight: 700; min-width: 58px; text-align: right; }
    .note, .desc { font-size: 12px; color: var(--ink2); }
    .desc { display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.55; }
    .kv { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; padding: 4px 0; }
    .kv span { color: var(--ink3); }
    .kv span:only-child { color: var(--ink); font-weight: 600; }
    .kv a { color: var(--ink); font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
    .entrar { width: 100%; margin-top: 10px; }

    /* Móvil: hoja inferior. */
    @media (max-width: 759px) {
      .sh { border-radius: 20px 20px 0 0; }
      @starting-style { .sh { transform: translateY(32px); opacity: 0; } }
      .gal__main { height: 150px; }
      .gal__th img { height: 44px; }
      .b { padding-bottom: 28px; }
    }
  `],
})
export class LmSheetComponent {
  private readonly svc = inject(PropertyService);
  readonly auth = inject(AuthService);

  readonly property = input<PropertyCard | null>(null);
  /** Ficha completa (con las habitaciones); llega después de la tarjeta. */
  readonly detalle = input<PropertyDetail | null>(null);
  readonly cerrar = output<void>();

  /** Foto mostrada, ligada a la propiedad: al cambiar de propiedad vuelve a la portada. */
  private readonly foto = signal<{ id: string; i: number } | null>(null);
  readonly indice = computed(() => {
    const f = this.foto();
    return f && f.id === this.property()?.id ? f.i : 0;
  });

  readonly fotos = computed(() => {
    const p = this.property();
    return p ? photoPaths(p).map((path) => this.svc.photoUrl(path) as string) : [];
  });
  readonly imagen = computed(() => {
    const p = this.property();
    if (!p) return null;
    return this.fotos()[this.indice()] ?? matterportThumb(tourEmbed(p));
  });

  readonly tipo = computed(() => propertyTypeKey(this.property()?.property_type ?? 'otro'));
  readonly direccion = computed(() => {
    const p = this.property();
    return p ? `${buildAddress(p)} ${p.postal_code}` : '';
  });
  readonly precio = computed(() => formatCAD(this.property()?.price));
  readonly habitaciones = computed(() => {
    const p = this.property();
    return p ? measuredRooms(p) : 0;
  });
  readonly tieneTour = computed(() => {
    const p = this.property();
    return !!p && tourEmbed(p) != null;
  });
  readonly superficie = computed(() => this.area(this.property()?.area ?? null));
  readonly dims = computed(() => {
    const d = this.detalle();
    return d && d.id === this.property()?.id ? d.property_dimensions : null;
  });
  readonly puedeEditar = computed(() =>
    canEditProperty(this.property(), this.auth.session()?.user?.id ?? null, this.auth.role()),
  );

  chip(s: PropertyStatus): string {
    return `gal__st ${CHIP[s]}`;
  }

  verFoto(i: number): void {
    const id = this.property()?.id;
    if (id) this.foto.set({ id, i });
  }

  medidas(w: number | null, l: number | null): string {
    return w != null && l != null ? `${formatNumber(w)} × ${formatNumber(l)} m` : '';
  }

  area(a: number | null): string {
    return a == null ? '—' : `${formatNumber(a, Number.isInteger(a) ? 0 : 1)} m²`;
  }
}
