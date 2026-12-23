import { Component, ElementRef, OnInit, computed, effect, inject, signal, viewChild, ChangeDetectionStrategy } from '@angular/core';
import { AbstractControl, FormControl, FormsModule, ReactiveFormsModule, ValidationErrors } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AuthService } from '../../core/auth/auth.service';
import { ScanService, ScanRequestFull, DimensionInput } from './scan.service';
import { PropertyService } from '../properties/property.service';
import { PhotoPickerComponent } from '../properties/shared/photo-picker.component';
import { PropertyMapComponent } from '../properties/quebec-city/property-map.component';
import { AppHeaderComponent } from '../../core/layout/app-header.component';
import { SafeTourUrlPipe } from '../../core/util/safe-url.pipe';
import { urlRecorrido } from '../../core/util/recorridos';
import { Property, PropertyMedia, ScanStatus } from '../../core/models/database.types';
import { buildAddress, formatDateParts, formatDateTime, formatNumber } from '../../core/util/format';
import { errorMessage } from '../../core/util/errors';
import { aparecer } from '../../core/util/motion';
import { scanStatusChip, scanStatusKey } from './scan-status';

/**
 * El campo de recorrido acepta solo URLs de los sitios permitidos, con la misma
 * regla que aplica el pipe al pintar (urlRecorrido, en core/util/recorridos.ts).
 * Vacío es válido: el campo es para añadir, no obligatorio.
 */
function validarRecorrido(c: AbstractControl<string>): ValidationErrors | null {
  return !c.value.trim() || urlRecorrido(c.value) ? null : { recorrido: true };
}

@Component({
  selector: 'app-scanner-dashboard',
  imports: [
    FormsModule, ReactiveFormsModule, RouterLink,
    MatButtonModule, MatFormFieldModule, MatInputModule, MatProgressBarModule, MatTooltipModule,
    PhotoPickerComponent, PropertyMapComponent, AppHeaderComponent, SafeTourUrlPipe, TranslocoDirective,
  ],
  template: `
    <ng-container *transloco="let t">
    <app-header />

    <main id="main" class="wrap page">
      <header class="pg-h">
        <div>
          <span class="eyebrow">{{ t('scanner.title') }}</span>
          <h1>{{ t('scanner.heading') }}</h1>
          <p>{{ t('scanner.lead') }}</p>
        </div>
      </header>

      @if (loading()) {
        <p class="state">{{ t('scanner.loading') }}</p>
      } @else if (loadError()) {
        <div class="card empty">
          <h2 #tituloError tabindex="-1">{{ t('scanner.loadErrorTitle') }}</h2>
          <p>{{ t('common.checkConnection') }}</p>
          <button mat-flat-button type="button" class="empty__btn" (click)="reintentar()">{{ t('common.retry') }}</button>
        </div>
      } @else if (requests().length === 0) {
        <div class="card empty">
          <svg class="empty__art" viewBox="0 0 120 80" aria-hidden="true">
            <path d="M10 70V10h60v24h40v36z"/><path d="M70 34v36M40 10v26M10 36h30"/>
            <path d="M4 76h112" stroke-dasharray="2 4"/>
          </svg>
          <h2>{{ t('scanner.emptyTitle') }}</h2>
          <p>{{ t('scanner.emptyText') }}</p>
        </div>
      } @else {
        <!-- Resumen del día: cuándo es la próxima visita y cuánto queda. -->
        <section class="card kpis" [attr.aria-label]="t('scanner.kpi.label')">
          <div class="kpi kpi--hero">
            <span class="kpi__lb">{{ t('scanner.kpi.next') }}</span>
            @if (next(); as n) {
              <span class="kpi__v">{{ n.when }}</span>
              <span class="kpi__s">{{ n.addr }}</span>
            } @else {
              <span class="kpi__v">—</span>
              <span class="kpi__s">{{ t('scanner.kpi.nextNone') }}</span>
            }
          </div>
          <div class="kpi">
            <span class="kpi__lb">{{ t('scanner.kpi.pending') }}</span>
            <span class="kpi__v">{{ pendingCount() }}</span>
          </div>
          <div class="kpi">
            <span class="kpi__lb">{{ t('scanner.kpi.done') }}</span>
            <span class="kpi__v">{{ doneCount() }}</span>
          </div>
        </section>

        <div class="list">
          @for (r of requests(); track r.id) {
            @let open = openId() === r.id;
            <article class="card req" [class.is-on]="open">
              <!-- Patrón «disclosure» de WAI-ARIA dentro de un encabezado: la
                   agenda se recorre por encabezados y cada visita se abre con
                   el teclado. mat-expansion-panel no puede ir dentro de un h2,
                   por eso este se mantiene propio. -->
              <h2 class="req__h">
                <button type="button" class="req__t" (click)="toggle(r, $event)"
                  [attr.aria-expanded]="open" [attr.aria-controls]="'req-' + r.id">
                  <!-- Ficha de calendario: decorativa, la fecha completa va en texto. -->
                  @let d = parts(r.scheduled_at);
                  <span class="cal" [class.cal--none]="!d" aria-hidden="true">
                    @if (d) {
                      <span class="cal__d">{{ d.day }}</span>
                      <span class="cal__m">{{ d.month }}</span>
                    } @else {
                      <svg class="i" viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>
                    }
                  </span>
                  <span class="req__txt">
                    <span class="req__exp tnum">{{ r.properties.expediente }}</span>
                    <span class="req__addr">{{ addr(r) }}</span>
                    <span class="req__when" [class.muted]="!r.scheduled_at">
                      @if (r.scheduled_at) {
                        {{ t('scanner.schedule') }} · {{ when(r.scheduled_at) }}
                      } @else {
                        {{ t('scanner.notScheduled') }}
                      }
                    </span>
                  </span>
                  <span [class]="chipFor(r.status)">{{ t(statusKey(r.status)) }}</span>
                  <svg class="i req__caret" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
                </button>
              </h2>

              <!-- El destino de aria-controls existe siempre; solo su contenido
                   depende de que la visita esté abierta. -->
              <div class="req__panel" [id]="'req-' + r.id">
                @if (open) {
                  <div class="req__b" #cuerpo>
                    @if (panelLoading()) {
                      <p class="state state--sm">{{ t('common.loading') }}</p>
                    } @else {
                      <!-- Cliente a visitar + ubicación -->
                      <div class="visit">
                        <section class="sub">
                          <h3>{{ t('scanner.client') }}</h3>
                          <p class="client">{{ r.properties.contact_first_name }} {{ r.properties.contact_last_name }}</p>
                          <div class="client__a">
                            <a mat-stroked-button [href]="'tel:' + r.properties.contact_phone">
                              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>
                              <span class="tnum">{{ r.properties.contact_phone }}</span>
                            </a>
                            <a mat-stroked-button [href]="'mailto:' + r.properties.contact_email">
                              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
                              <span class="ell">{{ r.properties.contact_email }}</span>
                            </a>
                          </div>
                        </section>
                        <section class="sub">
                          <h3>{{ t('scanner.location') }}</h3>
                          <p class="muted">{{ addr(r) }}@if (r.properties.neighbourhood) { · {{ r.properties.neighbourhood }} }</p>
                          @if (r.properties.latitude != null && r.properties.longitude != null) {
                            <div class="loc" [class.loc--big]="mapBig()">
                              <button mat-stroked-button type="button" class="loc__btn" (click)="mapBig.set(!mapBig())">
                                {{ mapBig() ? t('scanner.reduce') : t('scanner.enlarge') }}
                              </button>
                              <app-property-map
                                [properties]="mapProps(r)"
                                [center]="{ lat: r.properties.latitude, lng: r.properties.longitude }"
                                [selectedId]="r.property_id"
                                [fullscreen]="true" />
                            </div>
                          }
                        </section>
                      </div>

                      <!-- Recorridos 3D: varios por propiedad -->
                      <section class="sub sub--rule">
                        <h3>{{ t('scanner.tour.label') }}</h3>
                        @if (tours().length) {
                          <div class="tours">
                            @for (tour of tours(); track $index) {
                              <figure class="tour">
                                <!-- Un recorrido guardado de un sitio no permitido no se
                                     pinta: se explica, y se puede quitar. -->
                                @if (tour.embed_url | safeTourUrl; as src) {
                                  <iframe [src]="src"
                                    [title]="t('scanner.tour.frame', { n: $index + 1 })"
                                    allow="xr-spatial-tracking; fullscreen" allowfullscreen loading="lazy"></iframe>
                                } @else {
                                  <p class="msg msg--error tour__no">{{ t('scanner.errors.tourHost') }}</p>
                                }
                                <button mat-icon-button type="button" class="tour__del" (click)="removeTour($index)"
                                  [attr.aria-label]="t('scanner.tour.remove', { n: $index + 1 })"
                                  [matTooltip]="t('scanner.tour.remove', { n: $index + 1 })">
                                  <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                                </button>
                              </figure>
                            }
                          </div>
                        }
                        <div class="tour-add">
                          <mat-form-field>
                            <mat-label>{{ t('scanner.tour.url') }}</mat-label>
                            <input #tourInput matInput type="url" inputmode="url" [formControl]="tourCtrl"
                              placeholder="https://my.matterport.com/show/?m=…"
                              autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="done"
                              (keydown.enter)="$event.preventDefault(); addTour()" />
                            <mat-hint>{{ t('scanner.tour.note') }}</mat-hint>
                            <mat-error>{{ t('scanner.errors.tourHost') }}</mat-error>
                          </mat-form-field>
                          <button mat-stroked-button type="button" class="tour-add__btn" (click)="addTour()">
                            {{ t('scanner.tour.add') }}
                          </button>
                        </div>
                      </section>

                      <section class="sub sub--rule">
                        <h3>{{ t('scanner.photos.label') }}</h3>
                        <app-photo-picker
                          [existing]="photos()"
                          [disabled]="busy()"
                          (existingRemove)="deletePhoto($event)" />
                      </section>

                      <!-- Dimensiones: aquí NACE el diferenciador de Rentaree, por
                           eso el bloque lleva la señal de verificado (pizarra). -->
                      <section class="sub sub--rule dims tools-dense">
                        <div class="sub__h">
                          <h3>{{ t('scanner.dims.title') }}</h3>
                          <span class="trust">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                              <path d="M2 8h20v8H2z"/><path d="M6 8v4M10 8v3M14 8v4M18 8v3"/>
                            </svg>
                            @let n = measuredCount();
                            {{ n === 1 ? t('property.card.measuredOne') : t('property.card.measured', { count: n }) }}
                          </span>
                        </div>
                        <p class="sub__lead">{{ t('scanner.dims.lead') }}</p>

                        <!-- Cada campo lleva su propia etiqueta (mat-label): en
                             estrecho no hay cabecera de columna que la supla. -->
                        <ol class="rooms">
                          @for (d of dims(); track $index; let i = $index) {
                            <li class="room">
                              <span class="room__n tnum" aria-hidden="true">{{ i + 1 }}</span>
                              <mat-form-field class="room__name">
                                <mat-label>{{ t('scanner.dims.room') }}</mat-label>
                                <input matInput [(ngModel)]="d.room_name" [placeholder]="t('scanner.dims.roomPlaceholder')"
                                  autocomplete="off" enterkeyhint="next" />
                              </mat-form-field>
                              <mat-form-field>
                                <mat-label>{{ t('scanner.dims.width') }}</mat-label>
                                <input matInput class="tnum" type="number" inputmode="decimal" step="0.01" min="0"
                                  [(ngModel)]="d.width" (ngModelChange)="recalc(d)" />
                              </mat-form-field>
                              <mat-form-field>
                                <mat-label>{{ t('scanner.dims.length') }}</mat-label>
                                <input matInput class="tnum" type="number" inputmode="decimal" step="0.01" min="0"
                                  [(ngModel)]="d.length" (ngModelChange)="recalc(d)" />
                              </mat-form-field>
                              <mat-form-field>
                                <mat-label>{{ t('scanner.dims.area') }}</mat-label>
                                <input matInput class="tnum" type="number" inputmode="decimal" step="0.01" min="0"
                                  [(ngModel)]="d.area" />
                              </mat-form-field>
                              <button mat-icon-button type="button" class="room__del" (click)="removeRow(i)"
                                [attr.aria-label]="t('scanner.dims.removeRow', { n: i + 1 })"
                                [matTooltip]="t('scanner.dims.removeRow', { n: i + 1 })">
                                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>
                              </button>
                            </li>
                          }
                        </ol>

                        <div class="dims__foot">
                          <button mat-stroked-button type="button" (click)="addRow()">
                            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
                            {{ t('scanner.dims.add') }}
                          </button>
                          <!-- El total no se teclea: es la suma que se escribe en
                               properties.area. aria-live porque cambia al escribir. -->
                          <p class="sum" aria-live="polite">
                            <span class="sum__lb">{{ t('scanner.dims.totalLabel') }}</span>
                            <span class="sum__v tnum">{{ total() }}<small>m²</small></span>
                          </p>
                        </div>
                      </section>

                      <div role="alert">
                        @if (errorKey() || errorText(); as _) {
                          <p class="msg msg--error">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                              aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>
                            @if (errorKey(); as key) { {{ t(key) }} } @else { {{ errorText() }} }
                          </p>
                        }
                      </div>

                      <!-- Pegadas abajo: el panel es largo y «guardar» no puede
                           quedar al final del scroll. -->
                      <div class="actions">
                        @if (busy()) {
                          @if (uploaded(); as u) {
                            <mat-progress-bar mode="determinate" [value]="(u.done / u.total) * 100"
                              [attr.aria-label]="t('scanner.uploading', { done: u.done, total: u.total })" />
                          } @else {
                            <mat-progress-bar mode="indeterminate" [attr.aria-label]="t('scanner.saving')" />
                          }
                        }
                        <!-- El botón pulsado dice qué está haciendo; el otro queda
                             desactivado con su texto de siempre. -->
                        <button mat-flat-button type="button" (click)="save(r, true)" [disabled]="busy()">
                          @if (guardando() === 'terminar') {
                            @if (uploaded(); as u) {
                              {{ t('scanner.uploading', { done: u.done, total: u.total }) }}
                            } @else {
                              {{ t('scanner.saving') }}
                            }
                          } @else {
                            {{ t('scanner.save') }}
                          }
                        </button>
                        <!-- Guardar a medias sin cerrar la visita. Una visita ya
                             terminada no lo necesita: guardar la deja terminada. -->
                        @if (r.status === 'solicitado' || r.status === 'agendado') {
                          <button mat-stroked-button type="button" (click)="save(r, false)" [disabled]="busy()">
                            @if (guardando() === 'seguir') {
                              @if (uploaded(); as u) {
                                {{ t('scanner.uploading', { done: u.done, total: u.total }) }}
                              } @else {
                                {{ t('scanner.saving') }}
                              }
                            } @else {
                              {{ t('scanner.saveDraft') }}
                            }
                          </button>
                        }
                        <a mat-stroked-button [routerLink]="['/propiedad', r.property_id]">{{ t('scanner.viewProperty') }}</a>
                      </div>
                    }
                  </div>
                }
              </div>
            </article>
          }
        </div>
      }
    </main>
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; min-height: 100dvh; }
    .page { max-width: 960px; padding-bottom: var(--s7); }
    .state { padding: var(--s7) var(--s4); text-align: center; color: var(--ink3); }
    .state--sm { padding: var(--s5) 0; }

    .empty { padding: var(--s7) var(--s5); text-align: center; display: flex; flex-direction: column; align-items: center; gap: var(--s2); }
    .empty__art { width: 120px; height: 80px; margin-bottom: var(--s3); fill: none; stroke: var(--sand2); stroke-width: 1.5; }
    .empty h2 { font-size: var(--fs-h3); }
    .empty p { color: var(--ink2); max-width: 44ch; }
    .empty h2:focus { outline: none; }
    .empty__btn { margin-top: var(--s3); }

    /* Móvil: la próxima visita a todo el ancho y las dos cifras debajo. */
    .kpis { margin-bottom: var(--s5); grid-template-columns: 1fr 1fr; }
    .kpi--hero { grid-column: 1 / -1; border-right: 0; }
    .kpi--hero .kpi__v { font-size: var(--fs-h3); line-height: 1.15; }
    @media (min-width: 640px) {
      .kpis { grid-template-columns: 1.6fr 1fr 1fr; }
      .kpi--hero { grid-column: auto; }
    }

    .list { display: flex; flex-direction: column; gap: var(--s3); }
    .req { overflow: clip; scroll-margin-top: calc(var(--top) + var(--s3)); transition: border-color var(--dur-fast) ease; }
    .req.is-on { border-color: var(--line2); }

    /* El h2 existe para navegar por encabezados; el aspecto vive en el botón. */
    .req__h { font: inherit; }
    .req__t {
      display: flex; align-items: center; gap: var(--s3); width: 100%; min-height: 76px;
      padding: var(--s3) var(--s4); text-align: left; background: none; border: 0; cursor: pointer;
      border-radius: inherit;
    }
    .req__t:focus-visible { outline-offset: -2px; }
    .cal {
      flex: none; display: flex; flex-direction: column; align-items: center; justify-content: center;
      width: 52px; height: 56px; border-radius: var(--r-sm); background: var(--linen); color: var(--ink);
    }
    .cal--none { color: var(--ink3); background: transparent; border: 1px dashed var(--line2); }
    .cal__d { font-family: var(--serif); font-size: 24px; font-weight: 600; line-height: 1; font-variant-numeric: lining-nums; }
    .cal__m { margin-top: 2px; font-size: var(--fs-micro); font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--bronze-d); }
    .req__txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .req__exp { font-size: var(--fs-micro); font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--ink3); }
    .req__addr { font-family: var(--serif); font-size: var(--fs-h3); font-weight: 600; line-height: 1.15; color: var(--ink); }
    .req__when { font-size: var(--fs-xs); color: var(--ink2); }
    .req__caret { color: var(--ink3); transition: transform var(--dur) var(--ease-out); }
    .req.is-on .req__caret { transform: rotate(180deg); }
    @media (hover: hover) and (pointer: fine) {
      .req__t:hover { background: var(--linen); }
      .req__t:hover .cal:not(.cal--none) { background: var(--card); }
    }
    @media (max-width: 559px) {
      /* El estado baja bajo la dirección: en una fila no caben las tres cosas. */
      .req__t { flex-wrap: wrap; }
      .req__txt { flex-basis: calc(100% - 52px - 20px - 2 * var(--s3)); }
      .req__t > .chip { order: 4; margin-left: calc(52px + var(--s3)); }
    }

    .req__panel:empty { display: none; }
    .req__b { padding: 0 var(--s4) 0; border-top: 1px solid var(--line); }

    .sub { padding-block: var(--s5); display: flex; flex-direction: column; gap: var(--s3); min-width: 0; }
    .sub--rule { border-top: 1px solid var(--line); }
    .sub h3 { font-size: var(--fs-h3); }
    .sub__h { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s2) var(--s3); }
    .sub__lead { color: var(--ink2); font-size: var(--fs-sm); }

    .visit { display: grid; gap: 0 var(--s6); }
    .client { font-weight: 600; font-size: var(--fs-base); }
    .client__a { display: flex; flex-wrap: wrap; gap: var(--s2); }
    .client__a a { max-width: 100%; }
    .mat-mdc-outlined-button .i { width: 18px; height: 18px; margin-right: var(--s2); }
    .ell { display: inline-block; max-width: min(56vw, 30ch); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: bottom; }
    .loc { position: relative; height: 240px; border-radius: var(--r-sm); overflow: hidden; border: 1px solid var(--line); }
    .loc--big { height: min(70dvh, 560px); }
    .loc__btn { position: absolute; left: 10px; top: 10px; z-index: 2; }

    .tours { display: grid; gap: var(--s3); }
    .tour { position: relative; aspect-ratio: 16 / 9; border-radius: var(--r-sm); overflow: hidden; border: 1px solid var(--line); background: var(--linen); }
    .tour iframe { width: 100%; height: 100%; border: 0; display: block; }
    /* Deja sitio al botón de quitar, arriba a la derecha. */
    .tour__no { margin: var(--s4); padding-right: 48px; }
    .tour__del { position: absolute; top: 6px; right: 6px; z-index: 2; background: var(--scrim); color: var(--ink); }
    .tour-add { display: grid; gap: var(--s2); align-items: start; }
    .tour-add__btn { height: 48px; }

    .rooms { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s3); }
    .room {
      display: grid; grid-template-columns: 1fr 1fr; gap: var(--s2) var(--s3); align-items: start;
      padding: var(--s3); border-radius: var(--r-sm); background: var(--linen);
    }
    .room__n { display: none; }
    .room__name { grid-column: 1 / -1; }
    .room__del { justify-self: end; align-self: center; color: var(--ink2); }
    .dims__foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s3); margin-top: var(--s2); }
    /* El total es una medida derivada: lleva la tinta de verificado. */
    .sum { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; margin-left: auto; }
    .sum__lb { font-size: var(--fs-micro); font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--ink3); }
    .sum__v { font-family: var(--serif); font-size: var(--fs-kpi); font-weight: 600; line-height: 1; color: var(--slate-ink); }
    .sum__v small { font-family: var(--font); font-size: var(--fs-xs); font-weight: 600; margin-left: 4px; color: var(--ink3); }

    .actions {
      position: sticky; bottom: 0; z-index: var(--z-sticky);
      display: flex; flex-wrap: wrap; gap: var(--s3); align-items: center;
      margin-inline: calc(-1 * var(--s4)); padding: var(--s3) var(--s4) var(--s4);
      background: linear-gradient(to top, var(--card) 78%, transparent);
    }
    .actions mat-progress-bar { flex: 0 0 100%; }
    .actions .mat-mdc-button-base { height: 48px; padding-inline: 24px; }
    [role=alert] .msg { margin-top: var(--s3); }

    @media (max-width: 759px) {
      /* Encima de la barra de pestañas inferior. */
      .actions { bottom: calc(66px + env(safe-area-inset-bottom, 0px)); }
      .actions .mat-mdc-button-base { flex: 1 1 auto; }
    }
    @media (min-width: 640px) {
      .tours { grid-template-columns: 1fr 1fr; }
      .tour:only-child { grid-column: 1 / -1; }
      .tour-add { grid-template-columns: 1fr auto; }
    }
    @media (min-width: 760px) {
      .req__t { padding: var(--s3) var(--s5); }
      .req__b { padding-inline: var(--s5); }
      .actions { margin-inline: calc(-1 * var(--s5)); padding-inline: var(--s5); }
      .visit { grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); }
      .loc { height: 260px; }
      /* En ancho, una fila por pieza, con su número y sin fondo. */
      .rooms { gap: 0; }
      .room {
        grid-template-columns: 24px minmax(0, 1.7fr) repeat(3, minmax(0, 1fr)) 40px;
        align-items: center; padding: var(--s2) 0; background: none; border-radius: 0;
        border-bottom: 1px solid var(--line);
      }
      .room__n { display: block; font-size: var(--fs-xs); font-weight: 700; color: var(--ink3); }
      .room__name { grid-column: auto; }
    }
  `],
})
export class ScannerDashboardComponent implements OnInit {
  private readonly svc = inject(ScanService);
  private readonly props = inject(PropertyService);
  private readonly snack = inject(MatSnackBar);
  private readonly i18n = inject(TranslocoService);
  readonly auth = inject(AuthService);

  private readonly picker = viewChild(PhotoPickerComponent);
  private readonly tourInput = viewChild<ElementRef<HTMLInputElement>>('tourInput');

  readonly requests = signal<ScanRequestFull[]>([]);
  /** La primera carga falló: se ofrece reintentar en vez de «no hay visitas». */
  readonly loadError = signal(false);
  private readonly tituloError = viewChild<ElementRef<HTMLElement>>('tituloError');
  readonly loading = signal(true);
  readonly openId = signal<string | null>(null);
  /** Cargando lo ya registrado de la visita recién abierta. */
  readonly panelLoading = signal(false);
  readonly dims = signal<DimensionInput[]>([]);
  readonly photos = signal<PropertyMedia[]>([]);
  readonly uploaded = signal<{ done: number; total: number } | null>(null);
  /** Qué botón se pulsó: «terminar» cierra la visita, «seguir» la deja abierta. */
  readonly guardando = signal<'terminar' | 'seguir' | null>(null);
  readonly busy = computed(() => this.guardando() !== null);
  /** Mapa de ubicación ampliado (solo hay una visita abierta a la vez). */
  readonly mapBig = signal(false);

  // Claves de traducción; el texto crudo solo para errores de Supabase sin clave.
  readonly errorKey = signal<string | null>(null);
  readonly errorText = signal<string | null>(null);

  /** Recorridos 3D guardados/añadidos de la propiedad. */
  readonly tours = signal<{ id?: string; embed_url: string }[]>([]);
  /**
   * URL del recorrido que se está por añadir. La validación del host vive en
   * el control para que el error salga bajo el campo (mat-error, anunciado).
   */
  readonly tourCtrl = new FormControl('', { nonNullable: true, validators: [validarRecorrido] });

  /** Visitas pendientes (ni terminadas ni canceladas). */
  readonly pendingCount = computed(
    () => this.requests().filter((r) => r.status !== 'completado' && r.status !== 'cancelado').length,
  );
  readonly doneCount = computed(() => this.requests().filter((r) => r.status === 'completado').length);

  /** Próxima visita planificada y pendiente, desde ahora. */
  readonly next = computed(() => {
    const now = new Date().toISOString();
    const r = this.requests().find(
      (x) => x.scheduled_at && x.scheduled_at >= now && x.status !== 'completado' && x.status !== 'cancelado',
    );
    const d = r ? formatDateParts(r.scheduled_at) : null;
    return r && d ? { when: `${d.day} ${d.month} · ${d.time}`, addr: buildAddress(r.properties) } : null;
  });

  /**
   * La consulta de vista se resuelve *después* de pintar, así que el efecto ve
   * el panel ya en el DOM. Solo hay una visita abierta a la vez: al cambiar de
   * ficha el @if destruye y recrea el nodo, y el efecto vuelve a dispararse.
   */
  private readonly cuerpo = viewChild<ElementRef<HTMLElement>>('cuerpo');

  constructor() {
    effect(() => {
      const el = this.cuerpo()?.nativeElement;
      // El desplegable añade media pantalla de golpe; la entrada indica de dónde
      // sale. `aparecer` no hace nada si el sistema pide movimiento reducido.
      if (el) void aparecer(el, { desplazamiento: 6 });
    });
    // El error sustituye a la lista (o al botón «Réessayer» pulsado): su título
    // toma el foco para que se anuncie y Tab lleve al botón.
    effect(() => this.tituloError()?.nativeElement.focus());
  }

  async ngOnInit(): Promise<void> {
    this.loading.set(true);
    await this.load();
    this.loading.set(false);
  }

  async reintentar(): Promise<void> {
    this.loading.set(true);
    await this.load();
    this.loading.set(false);
  }

  statusKey(s: ScanStatus): string {
    return scanStatusKey(s);
  }

  chipFor(s: ScanStatus): string {
    return scanStatusChip(s);
  }

  addr(r: ScanRequestFull): string {
    return buildAddress(r.properties);
  }

  /** Fecha + hora de la visita en el idioma activo. */
  when(iso: string | null): string {
    return formatDateTime(iso);
  }

  parts(iso: string | null): ReturnType<typeof formatDateParts> {
    return formatDateParts(iso);
  }

  /**
   * Array estable de una sola propiedad para el mapa. Evita crear un array nuevo
   * en cada ciclo de detección de cambios, que re-renderizaría los marcadores.
   */
  private readonly mapCache = new Map<string, Property[]>();
  mapProps(r: ScanRequestFull): Property[] {
    const cached = this.mapCache.get(r.id);
    if (cached && cached[0] === r.properties) return cached;
    const arr = [r.properties];
    this.mapCache.set(r.id, arr);
    return arr;
  }

  /** Piezas con nombre: las que saveDimensions() va a guardar. */
  measuredCount(): number {
    return this.dims().filter((d) => d.room_name.trim() !== '').length;
  }

  /** Suma de las piezas en el idioma activo (84,60 en fr). */
  total(): string {
    // Mismo criterio que saveDimensions(): una fila sin nombre no se guarda,
    // así que tampoco cuenta en el total que se escribirá en properties.area.
    return formatNumber(
      this.dims()
        .filter((d) => d.room_name.trim() !== '')
        .reduce((sum, d) => sum + (Number(d.area) || 0), 0),
    );
  }

  /** Añade la URL escrita a la lista de recorridos (validando el host). */
  addTour(): void {
    const url = this.tourCtrl.value.trim();
    if (!url) return;
    if (!this.tourValid()) return;
    this.tours.update((rows) => [...rows, { embed_url: url }]);
    this.tourCtrl.reset('');
  }

  removeTour(i: number): void {
    this.tours.update((rows) => rows.filter((_, idx) => idx !== i));
  }

  /** Abre una solicitud y carga lo ya registrado. */
  async toggle(r: ScanRequestFull, ev: Event): Promise<void> {
    this.clearError();

    if (this.openId() === r.id) {
      this.openId.set(null);
      return;
    }
    const card = (ev.currentTarget as HTMLElement).closest('article');
    this.openId.set(r.id);
    this.mapBig.set(false);
    this.tourCtrl.reset('');
    this.tours.set([]);
    this.photos.set([]);
    this.dims.set([]);

    // Si se cierra otra visita más arriba, la que se abre sube de golpe y puede
    // salir de la pantalla: se la vuelve a traer (sin animar si se pide menos
    // movimiento).
    requestAnimationFrame(() => {
      if (card && card.getBoundingClientRect().top < 0) {
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
        card.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
      }
    });

    this.panelLoading.set(true);
    try {
      const [tours, photos, existing] = await Promise.all([
        this.svc.listTours(r.property_id),
        this.props.listPhotos(r.property_id),
        this.svc.listDimensions(r.property_id),
      ]);
      // Si mientras tanto se abrió otra visita, esta respuesta ya no vale.
      if (this.openId() !== r.id) return;
      this.tours.set(tours.map((m) => ({ id: m.id, embed_url: m.embed_url ?? '' })));
      this.photos.set(photos);
      this.dims.set(
        existing.length
          ? existing.map((d) => ({
              room_name: d.room_name,
              width: d.width,
              length: d.length,
              area: d.area,
              unit: d.unit,
            }))
          : [this.emptyRow()],
      );
    } catch (e) {
      this.showError(e, 'scanner.errors.load');
    } finally {
      if (this.openId() === r.id) this.panelLoading.set(false);
    }
  }

  addRow(): void {
    this.dims.update((rows) => [...rows, this.emptyRow()]);
  }

  removeRow(i: number): void {
    this.dims.update((rows) => rows.filter((_, idx) => idx !== i));
  }

  /** Al escribir ancho y largo, calcula la superficie. */
  recalc(d: DimensionInput): void {
    const w = Number(d.width);
    const l = Number(d.length);
    if (w > 0 && l > 0) d.area = Number((w * l).toFixed(2));
  }

  /** Borra una foto ya guardada (fila + archivo del bucket). */
  async deletePhoto(m: PropertyMedia): Promise<void> {
    this.clearError();
    try {
      await this.props.deletePhoto(m);
      this.photos.update((rows) => rows.filter((p) => p.id !== m.id));
    } catch {
      // La foto sigue a la vista, así que el estado se explica solo: basta un aviso.
      this.snack.open(this.i18n.translate('scanner.errors.deletePhoto'), undefined, {
        panelClass: 'snack--error',
        politeness: 'assertive',
        duration: 7000,
      });
    }
  }

  /**
   * Guarda recorridos, fotos y piezas. Con `terminar` marca además la visita
   * como completada; sin él la deja como estaba, para seguir otro día. Lo
   * guardado se ve en la ficha en los dos casos: las piezas y los recorridos
   * no dependen del estado de la visita.
   */
  async save(r: ScanRequestFull, terminar: boolean): Promise<void> {
    this.clearError();
    // Lo que quede escrito en el campo también se guarda, si es válido.
    if (!this.tourValid()) return;

    this.guardando.set(terminar ? 'terminar' : 'seguir');
    try {
      // Todos los recorridos (los guardados/añadidos + el que quede en el campo).
      // saveTours() reemplaza el conjunto guardado: hay que mandarlo completo.
      const urls = [...this.tours().map((t) => t.embed_url), this.tourCtrl.value]
        .map((u) => u.trim())
        .filter(Boolean);
      if (urls.some((u) => !urlRecorrido(u))) {
        this.errorKey.set('scanner.errors.tourHost');
        return;
      }
      await this.svc.saveTours(r.property_id, urls);
      this.tours.set(urls.map((embed_url) => ({ embed_url })));
      this.tourCtrl.reset('');

      // Las nuevas fotos van detrás de las que ya estaban.
      const files = this.picker()?.files() ?? [];
      if (files.length) {
        const startOrder = this.photos().reduce((max, p) => Math.max(max, p.sort_order + 1), 0);
        this.uploaded.set({ done: 0, total: files.length });
        await this.props.uploadPhotos(r.property_id, files, {
          startOrder,
          onProgress: (done, total) => this.uploaded.set({ done, total }),
        });
        this.picker()?.clear();
        this.photos.set(await this.props.listPhotos(r.property_id));
      }

      // También reemplaza el conjunto; la base recalcula properties.area como la suma.
      await this.svc.saveDimensions(r.property_id, this.dims());
      if (terminar) await this.svc.updateStatus(r.id, 'completado');

      this.snack.open(this.i18n.translate(terminar ? 'scanner.saved' : 'scanner.savedDraft'));
      await this.load();
    } catch (e) {
      this.showError(e, 'scanner.errors.save');
    } finally {
      this.uploaded.set(null);
      this.guardando.set(null);
    }
  }

  /**
   * Valida el campo de recorrido. Si no vale, enseña el error bajo el campo y
   * le pasa el foco: el lector lee la etiqueta y el error asociado.
   */
  private tourValid(): boolean {
    if (this.tourCtrl.valid) return true;
    this.tourCtrl.markAsTouched();
    this.tourInput()?.nativeElement.focus();
    return false;
  }

  /** Con mensaje de Supabase se muestra tal cual; sin él, la clave genérica. */
  private showError(e: unknown, fallbackKey: string): void {
    const raw = errorMessage(e, '');
    this.errorKey.set(raw ? null : fallbackKey);
    this.errorText.set(raw || null);
  }

  private clearError(): void {
    this.errorKey.set(null);
    this.errorText.set(null);
  }

  private emptyRow(): DimensionInput {
    return { room_name: '', width: null, length: null, area: null, unit: 'm' };
  }

  /**
   * Agenda: visitas ordenadas por fecha (las agendadas primero, sin fecha al
   * final). Sin estado de carga: al recargar tras guardar, la visita abierta
   * conserva su DOM (el @for sigue la fila por id).
   */
  private async load(): Promise<void> {
    try {
      const rows = await this.svc.listRequests();
      rows.sort((a, b) => {
        if (!a.scheduled_at && !b.scheduled_at) return 0;
        if (!a.scheduled_at) return 1;
        if (!b.scheduled_at) return -1;
        return a.scheduled_at.localeCompare(b.scheduled_at);
      });
      this.requests.set(rows);
      this.loadError.set(false);
    } catch {
      // Una recarga tras guardar que falla conserva la lista que ya se ve; solo
      // sin nada que enseñar se muestra el error (antes salía «aucune visite»).
      if (this.requests().length === 0) this.loadError.set(true);
    }
  }
}
