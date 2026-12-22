import { Component, ElementRef, effect, inject, input, output, ChangeDetectionStrategy } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { PropertyCard, PropertyService } from '../properties/property.service';
import { isScanned, matterportThumb, photoPaths, tourEmbed } from '../properties/shared/property-media';
import { propertyTypeKey } from '../../core/config/constants';
import { formatCAD } from '../../core/util/format';
import { prefiereMenosMovimiento } from '../../core/util/motion';
import { AccesoCiudad } from './live-map.model';

/**
 * Panel de propiedades de la carte vivante ("Biens de l'agence" en la
 * referencia): título del lugar, accesos rápidos y la lista de propiedades
 * con miniatura, nombre en serif, estado · precio y su tecla.
 *
 * En móvil no cabe un panel lateral: la misma lista pasa a ser una tira de
 * tarjetas que se desliza en horizontal sobre la barra inferior.
 */
@Component({
  selector: 'app-lm-rail',
  imports: [TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      @if (!movil()) {
        <aside class="rail glass" [attr.aria-label]="t('liveMap.title')">
          <div class="rail__t">
            <span class="eyebrow">{{ t('liveMap.title') }}</span>
            <p class="rail__lugar">{{ titulo() }}</p>
            <p class="rail__sub">{{ t('liveMap.rail.sub', { province: t('provinces.QC'), count: propiedades().length }) }}</p>
          </div>

          <div class="rail__list">
            <ul class="lst">
              <li>
                <button type="button" class="ri" (click)="verTodo.emit()">
                  <span class="ic" aria-hidden="true">
                    <svg class="i" viewBox="0 0 24 24"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>
                  </span>
                  <span class="tx">
                    <b>{{ t('liveMap.rail.overview') }}</b>
                    <small>{{ t('liveMap.rail.overviewSub') }}</small>
                  </span>
                  <span class="kbd" aria-hidden="true">O</span>
                </button>
              </li>
              @for (c of ciudades(); track c.nombre) {
                <li>
                  <button type="button" class="ri" (click)="ciudad.emit(c)">
                    <span class="ic" aria-hidden="true">
                      <svg class="i" viewBox="0 0 24 24"><path d="M4 21V9l5-3v15M9 21V4l7 4v13M16 21v-8l4 2v6M3 21h18"/></svg>
                    </span>
                    <span class="tx">
                      <b>{{ c.nombre }}</b>
                      <small>{{ t('liveMap.rail.forRent', { count: c.cantidad }) }}</small>
                    </span>
                    @if (c.tecla) { <span class="kbd" aria-hidden="true">{{ c.tecla.toUpperCase() }}</span> }
                  </button>
                </li>
              }
            </ul>

            <h2 class="sep">{{ t('liveMap.rail.listTitle') }}</h2>
            @if (!propiedades().length) {
              <p class="vacio">{{ cargando() ? t('common.loading') : t('liveMap.rail.empty') }}</p>
            }
            <ul class="lst">
              @for (p of propiedades(); track p.id; let i = $index) {
                <li>
                  <button type="button" class="ri ri--p" [class.on]="p.id === selectedId()"
                    [attr.aria-current]="p.id === selectedId() ? 'true' : null"
                    [attr.data-id]="p.id" (click)="elegir.emit(p.id)">
                    @if (miniatura(p); as src) {
                      <img [src]="src" alt="" loading="lazy" decoding="async" />
                    } @else {
                      <span class="ph" aria-hidden="true">
                        <svg viewBox="0 0 52 38" fill="none" stroke="currentColor" stroke-width="1.2">
                          <rect x="8" y="7" width="36" height="24"/><path d="M28 7v13h16"/>
                        </svg>
                      </span>
                    }
                    <span class="tx">
                      <b>
                        <span class="nm">{{ nombre(p) }}</span>
                        @if (escaneada(p)) {
                          <svg class="i cubo" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5"/><path d="M12 12v10"/></svg>
                          <span class="sr-only">{{ t('property.card.badge3d') }}</span>
                        }
                      </b>
                      <small><span class="dot" aria-hidden="true"></span><span class="ell">{{ t(tipo(p)) }} · <span class="tnum">{{ precio(p) }}</span>{{ t('property.perMonth') }}</span></small>
                    </span>
                    @if (i < 9) { <span class="kbd" aria-hidden="true">{{ i + 1 }}</span> }
                  </button>
                </li>
              }
            </ul>
          </div>
        </aside>
      } @else {
        <ul class="tira" [attr.aria-label]="t('liveMap.rail.listTitle')">
          @for (p of propiedades(); track p.id) {
            <li>
              <button type="button" class="tc glass" [class.on]="p.id === selectedId()"
                [attr.aria-current]="p.id === selectedId() ? 'true' : null"
                [attr.data-id]="p.id" (click)="elegir.emit(p.id)">
                @if (miniatura(p); as src) {
                  <img [src]="src" alt="" loading="lazy" decoding="async" />
                } @else {
                  <span class="ph" aria-hidden="true">
                    <svg viewBox="0 0 52 38" fill="none" stroke="currentColor" stroke-width="1.2">
                      <rect x="8" y="7" width="36" height="24"/><path d="M28 7v13h16"/>
                    </svg>
                  </span>
                }
                <span class="tx">
                  <b>{{ nombre(p) }}</b>
                  <small>
                    @if (escaneada(p)) {
                      <svg class="i cubo" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5"/><path d="M12 12v10"/></svg>
                      <span class="sr-only">{{ t('property.card.badge3d') }}</span>
                    }
                    {{ t(tipo(p)) }}
                  </small>
                  <span class="pr tnum">{{ precio(p) }}<small>{{ t('property.perMonth') }}</small></span>
                </span>
              </button>
            </li>
          }
        </ul>
      }
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }

    .rail { display: flex; flex-direction: column; height: 100%; border-radius: 18px; overflow: hidden; }
    .rail__t { padding: 18px 18px 12px; border-bottom: 1px solid var(--line); }
    .rail__lugar { font-family: var(--serif); font-size: 30px; font-weight: 500; line-height: 1.05; margin-top: 3px; }
    .rail__sub { font-size: 11.5px; color: var(--ink3); margin-top: 2px; }
    .rail__list { flex: 1; overflow: auto; padding: 8px; overscroll-behavior: contain; }

    .lst { list-style: none; margin: 0; padding: 0; }
    .sep {
      font-family: var(--font); font-size: var(--fs-micro); font-weight: 700; letter-spacing: 0.22em;
      text-transform: uppercase; color: var(--ink3); padding: 12px 8px 6px;
    }
    .vacio { font-size: var(--fs-xs); color: var(--ink3); padding: 4px 8px 8px; }

    .ri {
      display: flex; align-items: center; gap: 10px; width: 100%; min-height: var(--touch);
      padding: 6px; border: 0; border-radius: 11px; background: none; cursor: pointer;
      font: inherit; color: inherit; text-align: left;
      transition: background-color var(--dur-fast) ease, transform var(--dur-press) var(--ease-out);
    }
    .ri:active { transform: scale(0.98); }
    .ri.on { background: var(--card); box-shadow: inset 0 0 0 1px var(--line2); }
    .ri img, .ri .ph { width: 52px; height: 38px; border-radius: 7px; object-fit: cover; flex: none; background: var(--linen2); }
    .ph { display: grid; place-items: center; color: var(--oak); }
    .ph svg { width: 100%; height: 100%; }
    .ic {
      display: grid; place-items: center; width: 38px; height: 38px; margin: 0 7px; flex: none;
      border-radius: var(--pill); border: 1px solid var(--line2); background: var(--cream); color: var(--bronze);
    }
    .tx { flex: 1; min-width: 0; }
    .tx b {
      display: flex; align-items: center; gap: 5px; min-width: 0;
      font-family: var(--serif); font-size: 16.5px; font-weight: 600; line-height: 1.15;
    }
    .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tx small {
      display: flex; align-items: center; gap: 5px; margin-top: 2px;
      font-size: max(10.5px, calc(var(--fs-xs) - 1px)); color: var(--ink3);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .ell { overflow: hidden; text-overflow: ellipsis; }
    .dot { width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--sage); }
    .cubo { width: 13px; height: 13px; color: var(--slate); }
    @media (hover: hover) and (pointer: fine) {
      .ri:not(.on):hover { background: color-mix(in srgb, var(--linen2) 70%, transparent); }
    }

    /* Tira móvil. */
    .tira {
      list-style: none; margin: 0; padding: 0 16px; display: flex; gap: 10px;
      overflow-x: auto; scroll-snap-type: x mandatory; scroll-padding-inline: 16px;
      overscroll-behavior-x: contain; scrollbar-width: none;
    }
    .tira::-webkit-scrollbar { display: none; }
    .tira li { scroll-snap-align: start; flex: none; }
    .tc {
      display: flex; align-items: center; gap: 12px; width: min(280px, 78vw); padding: 8px;
      border-radius: 16px; cursor: pointer; font: inherit; color: inherit; text-align: left;
      transition: transform var(--dur-press) var(--ease-out);
    }
    .tc:active { transform: scale(0.97); }
    .tc.on { background: var(--card); box-shadow: inset 0 0 0 1.5px var(--espresso), var(--shadow-float); }
    .tc img, .tc .ph { width: 76px; height: 68px; border-radius: 10px; object-fit: cover; flex: none; background: var(--linen2); }
    .tc .tx b { display: block; font-size: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tc .tx small { font-size: var(--fs-xs); }
    .pr { display: block; margin-top: 2px; font-family: var(--serif); font-size: 18px; color: var(--bronze-d); }
    .pr small { display: inline; font-family: var(--font); font-size: var(--fs-xs); color: var(--ink3); }
  `],
})
export class LmRailComponent {
  private readonly svc = inject(PropertyService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly propiedades = input<PropertyCard[]>([]);
  readonly selectedId = input<string | null>(null);
  readonly ciudades = input<AccesoCiudad[]>([]);
  readonly titulo = input('');
  readonly cargando = input(false);
  readonly movil = input(false);

  readonly elegir = output<string>();
  readonly verTodo = output<void>();
  readonly ciudad = output<AccesoCiudad>();

  constructor() {
    // La propiedad elegida en el mapa se trae a la vista en la lista.
    effect(() => {
      const id = this.selectedId();
      if (!id) return;
      queueMicrotask(() => {
        const el = this.host.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
        el?.scrollIntoView({
          block: 'nearest',
          inline: 'center',
          behavior: prefiereMenosMovimiento() ? 'auto' : 'smooth',
        });
      });
    });
  }

  miniatura(p: PropertyCard): string | null {
    const [portada] = photoPaths(p);
    return portada ? this.svc.photoUrl(portada) : matterportThumb(tourEmbed(p));
  }

  nombre(p: PropertyCard): string {
    return p.title?.trim() || p.street;
  }

  tipo(p: PropertyCard): string {
    return propertyTypeKey(p.property_type);
  }

  precio(p: PropertyCard): string {
    return formatCAD(p.price);
  }

  escaneada(p: PropertyCard): boolean {
    return isScanned(p);
  }
}
