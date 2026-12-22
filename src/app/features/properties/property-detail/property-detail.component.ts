import {
  Component, ElementRef, Injector, OnInit, afterNextRender, computed, inject, signal, viewChild,
  ChangeDetectionStrategy
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { AuthService } from '../../../core/auth/auth.service';
import { PropertyService, PropertyCard, PropertyDetail, canEditProperty } from '../property.service';
import { ScanService, ScanVisit } from '../../scanning/scan.service';
import { scanStatusChip, scanStatusKey } from '../../scanning/scan-status';
import { AppHeaderComponent } from '../../../core/layout/app-header.component';
import { PropertyMapComponent } from '../quebec-city/property-map.component';
import { PropertyCardComponent } from '../shared/property-card.component';
import { tourEmbed } from '../shared/property-media';
import { FloorModelComponent } from './floor-model.component';
import { SafeTourUrlPipe } from '../../../core/util/safe-url.pipe';
import { propertyTypeKey } from '../../../core/config/constants';
import { buildAddress, formatCAD, formatDateTime, formatNumber } from '../../../core/util/format';
import { errorMessage } from '../../../core/util/errors';
import { PropertyStatus } from '../../../core/models/database.types';

type View = 'fotos' | 'tour' | 'maqueta' | 'plano';

@Component({
  selector: 'app-property-detail',
  imports: [
    RouterLink,
    SafeTourUrlPipe,
    TranslocoDirective,
    MatButtonModule,
    MatTableModule,
    MatTabsModule,
    AppHeaderComponent,
    PropertyMapComponent,
    PropertyCardComponent,
    FloorModelComponent,
  ],
  template: `
    <ng-container *transloco="let tr">
    <app-header />

    @if (loading()) {
      <main id="main" class="wrap state"><p role="status">{{ tr('property.detail.loading') }}</p></main>
    } @else if (loadError()) {
      <main id="main" class="wrap state">
        <h1 #tituloError tabindex="-1">{{ tr('property.detail.loadErrorTitle') }}</h1>
        <p>{{ tr('common.checkConnection') }}</p>
        <div class="state__acts">
          <button mat-flat-button type="button" (click)="reintentar()">{{ tr('common.retry') }}</button>
          <a mat-stroked-button routerLink="/quebec-city">{{ tr('property.detail.notFoundBack') }}</a>
        </div>
      </main>
    } @else if (!property()) {
      <main id="main" class="wrap state">
        <h1>{{ tr('property.detail.notFoundTitle') }}</h1>
        <a routerLink="/quebec-city">{{ tr('property.detail.notFoundBack') }}</a>
      </main>
    } @else {
      @let p = property()!;

      <main id="main" class="wrap page">
        <a class="back" routerLink="/quebec-city">{{ tr('nav.backToProperties') }}</a>

        <header class="head">
          <div>
            <span class="eyebrow">{{ tr(typeKey()) }} · <span class="tnum">{{ p.expediente }}</span></span>
            <h1>{{ p.title || tr(typeKey()) }}</h1>
            <p class="addr">{{ address() }}@if (p.neighbourhood) { · {{ p.neighbourhood }} }</p>
          </div>
          <div class="head__p">
            <p class="price tnum">{{ price() }} <small>{{ tr('property.perMonth') }}</small></p>
            @if (canEdit()) {
              <div class="head__acts">
                <a mat-stroked-button [routerLink]="['/propiedad', p.id, 'editar']">{{ tr('property.detail.edit') }}</a>
                @if (p.status !== 'inactiva' && !confirmandoRetiro()) {
                  <button #btnRetirar mat-button type="button" class="retirar" (click)="pedirRetiro()">{{ tr('property.detail.retire.action') }}</button>
                }
              </div>
            }
          </div>
        </header>

        <!-- Eliminar un anuncio es retirarlo (status inactiva), nunca borrarlo:
             se confirma aquí mismo, y mientras está retirado se avisa y se
             ofrece volver a publicarlo. Solo lo ven el dueño y el administrador. -->
        @if (canEdit()) {
          @if (confirmandoRetiro()) {
            <section class="retiro" aria-labelledby="retiro-t">
              <p id="retiro-t" class="retiro__t" tabindex="-1" data-foco>{{ tr('property.detail.retire.confirm') }}</p>
              <div class="retiro__a">
                <button mat-button type="button" (click)="cancelarRetiro()" [disabled]="cambiando()">{{ tr('common.cancel') }}</button>
                <button mat-flat-button type="button" (click)="retirar()" [disabled]="cambiando()">
                  {{ cambiando() ? tr('property.detail.retire.working') : tr('property.detail.retire.action') }}
                </button>
              </div>
            </section>
          } @else if (p.status === 'inactiva') {
            <section class="retiro" aria-labelledby="retiro-t">
              <div class="retiro__t">
                <h2 id="retiro-t" class="retiro__h" tabindex="-1" data-foco>{{ tr('property.detail.retire.doneTitle') }}</h2>
                <p class="retiro__p">{{ tr('property.detail.retire.doneText') }}</p>
              </div>
              <button mat-stroked-button type="button" (click)="republicar()" [disabled]="cambiando()">{{ tr('property.detail.retire.republish') }}</button>
            </section>
          }
        }

        <!-- Visor: cada vista se crea solo al abrir su pestaña (matTabContent). -->
        <section #viewer class="viewer">
          @if (views().length) {
            <mat-tab-group [selectedIndex]="tabIndex()" (selectedIndexChange)="onTab($event)"
              animationDuration="0ms" [dynamicHeight]="true" [aria-label]="tr('property.detail.viewer')">
              @for (v of views(); track v) {
                <mat-tab>
                  <ng-template mat-tab-label>
                    @switch (v) {
                      @case ('fotos') { {{ tr('property.detail.tabs.photos') }} <span class="tab-n">{{ photos().length }}</span> }
                      @case ('tour') { <span class="tab-trust">{{ tr('property.detail.tabs.tour') }}</span> }
                      @case ('maqueta') { <span class="tab-trust">{{ tr('property.detail.tabs.model') }}</span> }
                      @case ('plano') { {{ tr('property.detail.tabs.plan') }} }
                    }
                  </ng-template>
                  <ng-template matTabContent>
                    <div class="pane">
                      @switch (v) {
                        @case ('fotos') {
                          <div class="gal">
                            <div #gal class="gal__track" (scroll)="onGalScroll()" tabindex="0" role="region"
                              [attr.aria-label]="tr('property.detail.tabs.photos')">
                              @for (src of photos(); track src; let i = $index) {
                                <img [src]="src" [attr.loading]="i === 0 ? 'eager' : 'lazy'" decoding="async"
                                  [alt]="tr('property.detail.photoAltN', { n: i + 1, total: photos().length })" />
                              }
                            </div>
                            @if (photos().length > 1) {
                              <button mat-icon-button type="button" class="gal__nav gal__nav--prev" (click)="goPhoto(photoIndex() - 1)"
                                [disabled]="photoIndex() === 0" [attr.aria-label]="tr('property.detail.prevPhoto')">
                                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
                              </button>
                              <button mat-icon-button type="button" class="gal__nav gal__nav--next" (click)="goPhoto(photoIndex() + 1)"
                                [disabled]="photoIndex() === photos().length - 1" [attr.aria-label]="tr('property.detail.nextPhoto')">
                                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
                              </button>
                              <span class="gal__count tnum">{{ photoIndex() + 1 }} / {{ photos().length }}</span>
                            }
                          </div>
                          @if (photos().length > 1) {
                            <div class="rail">
                              @for (src of photos(); track src; let i = $index) {
                                <button type="button" class="rail__i" [class.is-on]="i === photoIndex()"
                                  [attr.aria-current]="i === photoIndex() ? 'true' : null" (click)="goPhoto(i)"
                                  [attr.aria-label]="tr('property.detail.goToPhoto', { n: i + 1 })">
                                  <img [src]="src" alt="" loading="lazy" />
                                </button>
                              }
                            </div>
                          }
                        }
                        @case ('tour') {
                          @if (tourUrl(); as tour) {
                            <div #tourBox class="frame">
                              <iframe [src]="tour | safeTourUrl" [title]="tr('property.detail.tourTitle')"
                                allow="xr-spatial-tracking; fullscreen; gyroscope; accelerometer" allowfullscreen loading="lazy"></iframe>
                            </div>
                            <div class="vbar">
                              <span class="trust">{{ tr('property.detail.tourBadge') }}</span>
                              <div class="vbar__a">
                                @if (canFullscreen) {
                                  <button mat-stroked-button type="button" (click)="fullscreen(tourBox)">{{ tr('property.model.full') }}</button>
                                }
                                <a mat-stroked-button [href]="tour" target="_blank" rel="noopener">{{ tr('property.detail.openTour') }}</a>
                              </div>
                            </div>
                          }
                        }
                        @case ('maqueta') {
                          <app-floor-model [rooms]="p.property_dimensions" [selected]="room()" (roomSelect)="room.set($event)" />
                        }
                        @case ('plano') {
                          @if (planUrl(); as pl) {
                            <div class="frame frame--plan"><img [src]="pl" [alt]="tr('property.detail.planAlt')" /></div>
                          }
                        }
                      }
                    </div>
                  </ng-template>
                </mat-tab>
              }
            </mat-tab-group>
          } @else {
            <div class="frame empty">
              <svg viewBox="0 0 200 140" fill="none" aria-hidden="true">
                <rect x="20" y="20" width="160" height="100" stroke="currentColor" stroke-width="1.5"/>
                <line x1="110" y1="20" x2="110" y2="74" stroke="currentColor" stroke-width="1.5"/>
                <line x1="110" y1="74" x2="180" y2="74" stroke="currentColor" stroke-width="1.5"/>
              </svg>
              <p>{{ tr('property.detail.noScan') }}</p>
            </div>
          }
        </section>

        <!-- Cifras. La superficie no se teclea: es la suma de las habitaciones
             medidas, así que se marca como medida (señal pizarra). -->
        <section class="card kpis facts">
          <div class="kpi">
            <span class="kpi__lb">{{ tr('property.detail.facts.type') }}</span>
            <span class="kpi__v kpi__v--sm">{{ tr(typeKey()) }}</span>
          </div>
          <div class="kpi">
            <span class="kpi__lb">{{ tr('property.detail.facts.area') }}</span>
            <span class="kpi__v">{{ areaText() }}</span>
            @if (measuredRooms() > 0) { <span class="kpi__s"><span class="trust">{{ tr('property.detail.facts.measured') }}</span></span> }
          </div>
          <div class="kpi">
            <span class="kpi__lb">{{ tr('property.detail.facts.bedrooms') }}</span>
            <span class="kpi__v">{{ p.bedrooms ?? '—' }}</span>
          </div>
          <div class="kpi">
            <span class="kpi__lb">{{ tr('property.detail.facts.bathrooms') }}</span>
            <span class="kpi__v">{{ p.bathrooms ?? '—' }}</span>
          </div>
        </section>

        <div class="cols">
          <div class="main-col">
            <section class="card">
              <div class="card__h">
                <h2>{{ tr('property.detail.dimensions.title') }}</h2>
                @if (measuredRooms(); as n) {
                  <span class="trust">{{ tr(n === 1 ? 'property.card.measuredOne' : 'property.card.measured', { count: n }) }}</span>
                }
              </div>
              <div class="card__b">
                <p class="lead">{{ tr('property.detail.dimensions.lead') }}</p>
                @if (dimRows().length) {
                  <div class="scroller" tabindex="0" role="region" [attr.aria-label]="tr('property.detail.dimensions.title')">
                    <table mat-table [dataSource]="dimRows()" class="dims">
                      <ng-container matColumnDef="room">
                        <th mat-header-cell *matHeaderCellDef>{{ tr('property.detail.dimensions.room') }}</th>
                        <td mat-cell *matCellDef="let d">
                          @if (hasModel()) {
                            <button type="button" class="room" [class.is-on]="room() === d.i" [attr.aria-pressed]="room() === d.i"
                              (click)="showRoom(d.i)" [attr.aria-label]="tr('property.detail.dimensions.showRoom', { room: d.name })">{{ d.name }}</button>
                          } @else { <span class="room">{{ d.name }}</span> }
                        </td>
                        <td mat-footer-cell *matFooterCellDef>{{ tr('property.detail.dimensions.total') }}</td>
                      </ng-container>
                      <ng-container matColumnDef="width">
                        <th mat-header-cell *matHeaderCellDef>{{ tr('property.detail.dimensions.width') }}</th>
                        <td mat-cell *matCellDef="let d" class="tnum">{{ d.w }}</td>
                        <td mat-footer-cell *matFooterCellDef></td>
                      </ng-container>
                      <ng-container matColumnDef="length">
                        <th mat-header-cell *matHeaderCellDef>{{ tr('property.detail.dimensions.length') }}</th>
                        <td mat-cell *matCellDef="let d" class="tnum">{{ d.l }}</td>
                        <td mat-footer-cell *matFooterCellDef></td>
                      </ng-container>
                      <ng-container matColumnDef="area">
                        <th mat-header-cell *matHeaderCellDef>{{ tr('property.detail.dimensions.area') }}</th>
                        <td mat-cell *matCellDef="let d" class="tnum">{{ d.a }}</td>
                        <td mat-footer-cell *matFooterCellDef class="tnum">{{ dimTotal() }}</td>
                      </ng-container>
                      <tr mat-header-row *matHeaderRowDef="dimCols"></tr>
                      <tr mat-row *matRowDef="let d; columns: dimCols" [class.is-on]="room() === d.i"></tr>
                      <tr mat-footer-row *matFooterRowDef="dimCols"></tr>
                    </table>
                  </div>
                } @else {
                  <p class="muted">{{ tr('property.detail.dimensions.empty') }}</p>
                }
              </div>
            </section>

            @if (p.description) {
              <section class="card">
                <div class="card__h"><h2>{{ tr('property.detail.description') }}</h2></div>
                <p class="card__b desc">{{ p.description }}</p>
              </section>
            }
          </div>

          <div class="side">
            <!-- Alquilar empieza por contactar, y eso exige sesión: sin ella la
                 base ni siquiera entrega el contacto (anon no lee esas columnas). -->
            <aside class="card contact">
              <span class="eyebrow eyebrow--muted">{{ tr('property.detail.contact.title') }}</span>
              @if (auth.isAuthenticated()) {
                <p class="contact__name">{{ p.contact_first_name }} {{ p.contact_last_name }}</p>
                <a mat-flat-button class="contact__btn" [href]="'tel:' + p.contact_phone">{{ p.contact_phone }}</a>
                <a mat-stroked-button class="contact__btn" [href]="'mailto:' + p.contact_email">{{ tr('property.detail.contact.email') }}</a>
                <p class="contact__note">{{ tr('property.detail.contact.note', { expediente: p.expediente }) }}</p>
              } @else {
                <p class="contact__lead">{{ tr('property.detail.contact.signInLead') }}</p>
                <a mat-flat-button class="contact__btn" routerLink="/auth" [queryParams]="{ volver: aqui() }">{{ tr('property.detail.contact.signIn') }}</a>
              }
            </aside>

            <!-- Visita de escaneo (fecha/hora + escáner). RLS decide si se ve. -->
            @if (visit(); as v) {
              <section class="visit">
                <span class="eyebrow">{{ tr('property.detail.visit.title') }}</span>
                <dl>
                  <dt>{{ tr('property.detail.visit.date') }}</dt>
                  <dd>{{ v.scheduled_at ? whenVisit(v.scheduled_at) : tr('property.detail.visit.pendingDate') }}</dd>
                  <dt>{{ tr('property.detail.visit.scanner') }}</dt>
                  <dd>{{ v.scanner ? v.scanner.first_name + ' ' + v.scanner.last_name : tr('property.detail.visit.pendingScanner') }}</dd>
                  <dt>{{ tr('property.detail.visit.status') }}</dt>
                  <dd><span [class]="statusChip(v.status)">{{ tr(statusKey(v.status)) }}</span></dd>
                </dl>
              </section>
            }
          </div>
        </div>

        <section class="card">
          <div class="card__h"><h2>{{ tr('property.detail.location.title') }}</h2></div>
          <div class="card__b">
            <p class="lead">{{ address() }}@if (p.neighbourhood) { · {{ p.neighbourhood }} }</p>
            @if (p.latitude != null && p.longitude != null) {
              <div class="loc" [class.loc--big]="mapBig()">
                <button mat-stroked-button type="button" class="loc__btn" (click)="mapBig.set(!mapBig())">
                  {{ mapBig() ? tr('property.detail.location.reduce') : tr('property.detail.location.enlarge') }}
                </button>
                <app-property-map [properties]="mapProps()" [center]="{ lat: p.latitude, lng: p.longitude }"
                  [selectedId]="p.id" [fullscreen]="true" />
              </div>
            }
          </div>
        </section>

        @if (nearby().length) {
          <section class="near">
            <h2 class="sec">{{ tr('property.detail.nearby.title') }}</h2>
            <div class="near__grid">
              @for (n of nearbyVisible(); track n.id) {
                <app-property-card [property]="n" layout="grid" [stretch]="true" />
              }
            </div>
            @if (hasMoreNearby()) {
              <button mat-stroked-button type="button" class="near__more" (click)="showMoreNearby()">
                {{ tr('property.detail.nearby.more') }}
              </button>
            }
          </section>
        }
      </main>

      <!-- Móvil: el teléfono siempre a mano (la ficha es larga). Sustituye a la
           barra de pestañas mientras se está en la ficha (ver styles.scss).
           Sin sesión, "Louer" lleva a entrar y vuelve aquí. -->
      <div class="callbar own-bar">
        <p class="price tnum">{{ price() }} <small>{{ tr('property.perMonth') }}</small></p>
        @if (auth.isAuthenticated()) {
          <a mat-flat-button [href]="'tel:' + p.contact_phone">{{ tr('property.detail.contact.call') }}</a>
        } @else {
          <a mat-flat-button routerLink="/auth" [queryParams]="{ volver: aqui() }">{{ tr('property.detail.contact.rent') }}</a>
        }
      </div>
    }
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    .state { padding-block: var(--s7); text-align: center; color: var(--ink3); }
    .state h1 { font-size: var(--fs-h2); margin-bottom: var(--s2); }
    .state h1:focus { outline: none; }
    .state__acts { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--s3); margin-top: var(--s4); }
    .page { max-width: 1160px; padding-block: var(--s4) var(--s7); display: flex; flex-direction: column; gap: var(--s5); }
    .back { align-self: flex-start; display: inline-flex; align-items: center; min-height: var(--touch);
      font-size: var(--fs-sm); font-weight: 600; text-decoration: none; color: var(--ink2); margin-bottom: calc(-1 * var(--s4)); }

    .head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--s3) var(--s5); }
    .head h1 { font-size: var(--fs-h1); font-weight: 500; margin-top: var(--s2); }
    .addr { color: var(--ink2); font-size: var(--fs-sm); margin-top: var(--s1); }
    .head__p { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s3) var(--s4); }
    .head__acts { display: flex; flex-wrap: wrap; gap: var(--s2); }
    .retirar { color: var(--terra-ink); }
    .retiro { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s3) var(--s4);
      padding: var(--s4) var(--s5); border: 1px solid var(--line); border-radius: var(--r); background: var(--linen); }
    .retiro__t { flex: 1 1 320px; font-weight: 600; color: var(--ink); outline: none; }
    .retiro__h { font-size: var(--fs-h3); outline: none; }
    .retiro__p { margin-top: var(--s1); font-size: var(--fs-sm); font-weight: 400; color: var(--ink2); }
    .retiro__a { display: flex; gap: var(--s2); }
    .price { font-family: var(--serif); font-size: 30px; font-weight: 500; color: var(--bronze-d); white-space: nowrap; }
    .price small { font-family: var(--font); font-size: var(--fs-xs); color: var(--ink3); font-weight: 500; }

    .tab-n { margin-left: 6px; font-size: var(--fs-xs); color: var(--ink3); }
    .tab-trust { color: var(--slate-ink); }
    .pane { padding-top: var(--s3); display: flex; flex-direction: column; gap: var(--s2); }
    .frame { position: relative; aspect-ratio: 4 / 3; border: 1px solid var(--line); border-radius: var(--r);
      overflow: hidden; background: var(--linen2); }
    .frame iframe { width: 100%; height: 100%; border: 0; display: block; }
    .frame--plan { background: var(--card); }
    .frame--plan img { width: 100%; height: 100%; object-fit: contain; }
    .empty { display: grid; place-content: center; justify-items: center; gap: var(--s3); color: var(--ink3); padding: var(--s5); text-align: center; font-size: var(--fs-sm); }
    .empty svg { width: 150px; color: var(--sand2); }
    .vbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s2); }
    .vbar__a { display: flex; gap: var(--s2); }

    .gal { position: relative; border-radius: var(--r); overflow: hidden; background: var(--linen2); }
    .gal__track { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none;
      overscroll-behavior-x: contain; aspect-ratio: 4 / 3; }
    .gal__track::-webkit-scrollbar { display: none; }
    .gal__track img { flex: 0 0 100%; width: 100%; height: 100%; object-fit: cover; scroll-snap-align: center; }
    .gal__nav { position: absolute; top: 50%; translate: 0 -50%; background: var(--scrim); box-shadow: var(--shadow); }
    .gal__nav--prev { left: 10px; } .gal__nav--next { right: 10px; }
    .gal__nav[disabled] { opacity: 0; pointer-events: none; }
    .gal__count { position: absolute; right: 12px; bottom: 12px; padding: 3px 10px; border-radius: var(--pill);
      background: var(--scrim); font-size: var(--fs-xs); font-weight: 600; }
    .rail { display: flex; gap: var(--s2); overflow-x: auto; scrollbar-width: thin; padding-bottom: 2px; }
    .rail__i { flex: none; width: 84px; height: 60px; padding: 0; border: 2px solid transparent; border-radius: var(--r-sm);
      overflow: hidden; background: var(--linen2); cursor: pointer; opacity: 0.72;
      transition: opacity var(--dur-fast) ease, border-color var(--dur-fast) ease; }
    .rail__i img { width: 100%; height: 100%; object-fit: cover; }
    .rail__i.is-on { opacity: 1; border-color: var(--bronze); }

    .facts .kpi { min-height: 0; }
    .kpi__v--sm { font-size: 24px; }
    @media (max-width: 599px) {
      .facts { grid-template-columns: 1fr 1fr; }
      .facts .kpi:nth-child(2) { border-right: 0; }
      .facts .kpi:nth-child(-n + 2) { border-bottom: 1px solid var(--line); }
    }

    .cols { display: grid; gap: var(--s5); align-items: start; }
    .main-col, .side { display: flex; flex-direction: column; gap: var(--s5); }
    @media (min-width: 901px) {
      .cols { grid-template-columns: minmax(0, 1fr) 320px; }
      .side { position: sticky; top: calc(var(--top) + var(--s4)); }
    }
    .lead { color: var(--ink2); font-size: var(--fs-sm); margin-bottom: var(--s3); }
    .muted { font-size: var(--fs-sm); }
    .desc { color: var(--ink2); line-height: 1.7; white-space: pre-line; }

    .dims { width: 100%; min-width: 440px; }
    .room { font: inherit; font-weight: 700; color: var(--ink); background: none; border: 0; padding: 0;
      min-height: var(--touch); text-align: left; }
    button.room { cursor: pointer; text-decoration: underline dotted var(--sand2); text-underline-offset: 4px; }
    .dims tr.is-on { background: var(--bronze-soft); }
    .dims .mat-mdc-footer-cell { font-weight: 700; color: var(--ink); border-top: 1px solid var(--line2); }

    .contact { padding: var(--s5); display: flex; flex-direction: column; gap: var(--s2); }
    .contact__name { font-family: var(--serif); font-size: var(--fs-h3); font-weight: 600; margin-bottom: var(--s2); }
    .contact__btn { width: 100%; height: 48px; }
    .contact__note { font-size: var(--fs-xs); color: var(--ink3); margin-top: var(--s1); }
    .contact__lead { font-size: var(--fs-sm); color: var(--ink2); margin-bottom: var(--s2); }
    .visit { background: var(--espresso); color: var(--cream); border-radius: var(--r); padding: var(--s5); }
    .visit .eyebrow { color: var(--bronze-l); margin-bottom: var(--s3); }
    .visit dl { display: grid; grid-template-columns: auto 1fr; gap: var(--s2) var(--s4); margin: 0; }
    .visit dt { font-size: var(--fs-xs); color: rgb(251 248 242 / 0.72); }
    .visit dd { margin: 0; text-align: right; font-size: var(--fs-sm); font-weight: 600; }

    .loc { position: relative; height: 300px; border-radius: var(--r-sm); overflow: hidden; border: 1px solid var(--line); }
    .loc--big { height: 520px; }
    .loc__btn { position: absolute; left: 10px; top: 10px; z-index: 2; }

    .near { display: flex; flex-direction: column; gap: var(--s4); }
    .near__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap: var(--s4); }
    .near__more { align-self: center; }

    .callbar { display: none; }
    @media (max-width: 900px) {
      .page { padding-bottom: calc(var(--s7) + 72px); }
      .callbar {
        position: fixed; left: 0; right: 0; bottom: 0; z-index: var(--z-sticky);
        display: flex; align-items: center; justify-content: space-between; gap: var(--s4);
        padding: var(--s2) var(--gutter) calc(var(--s2) + env(safe-area-inset-bottom, 0px));
        background: var(--cream); border-top: 1px solid var(--line); box-shadow: 0 -6px 24px rgb(60 40 20 / 0.08);
      }
      .callbar .price { font-size: 24px; }
      .callbar a { height: 48px; padding-inline: 28px; }
    }
    @media (min-width: 760px) { .frame, .gal__track { aspect-ratio: 16 / 9; max-height: min(62vh, 640px); } }
  `],
})
export class PropertyDetailComponent implements OnInit {
  private readonly svc = inject(PropertyService);
  private readonly scan = inject(ScanService);
  readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly snack = inject(MatSnackBar);
  private readonly i18n = inject(TranslocoService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly btnRetirar = viewChild<string, ElementRef<HTMLButtonElement>>('btnRetirar', { read: ElementRef });

  private readonly viewer = viewChild<ElementRef<HTMLElement>>('viewer');
  private readonly gal = viewChild<ElementRef<HTMLDivElement>>('gal');

  readonly canFullscreen = typeof document !== 'undefined' && !!document.fullscreenEnabled;
  private readonly reduced =
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Espejo de la política RLS: solo decide si se ve el botón de editar. */
  readonly canEdit = computed(() =>
    canEditProperty(this.property(), this.auth.session()?.user?.id ?? null, this.auth.role()),
  );

  readonly property = signal<PropertyDetail | null>(null);
  readonly loading = signal(true);
  /** La consulta falló (red, servidor): no es lo mismo que «no existe». */
  readonly loadError = signal(false);
  private readonly tituloError = viewChild<ElementRef<HTMLElement>>('tituloError');
  /** Id pedido por la ruta, para reintentar. */
  private idActual = '';
  /** Cuenta las cargas: una respuesta de una carga anterior se descarta. */
  private carga = 0;
  /** Retirar el anuncio ("eliminar"): primero se confirma en línea. */
  readonly confirmandoRetiro = signal(false);
  /** Escribiendo el nuevo estado (retirar o volver a publicar). */
  readonly cambiando = signal(false);
  /** Esta ficha, para volver a ella tras entrar (?volver=). */
  readonly aqui = computed(() => `/propiedad/${this.property()?.id ?? ''}`);
  readonly tab = signal<View>('fotos');
  readonly photoIndex = signal(0);
  /** Habitación resaltada (índice en property_dimensions): tabla ↔ maqueta. */
  readonly room = signal<number | null>(null);
  /** Visita de escaneo (fecha/hora + escáner). Null si no hay o no es visible por RLS. */
  readonly visit = signal<ScanVisit | null>(null);

  /** Propiedades cercanas disponibles; se muestran de 6 en 6 con "Mostrar más". */
  readonly nearby = signal<PropertyCard[]>([]);
  readonly nearbyShown = signal(6);
  readonly nearbyVisible = computed(() => this.nearby().slice(0, this.nearbyShown()));
  readonly hasMoreNearby = computed(() => this.nearby().length > this.nearbyShown());

  /** Mapa de ubicación ampliado (alto mayor). */
  readonly mapBig = signal(false);
  /** Array estable de una sola propiedad para el mapa de ubicación. */
  readonly mapProps = computed(() => {
    const p = this.property();
    return p ? [p as PropertyCard] : [];
  });

  readonly photos = computed(() => {
    const p = this.property();
    if (!p) return [] as string[];
    return p.property_media
      .filter((m) => m.media_type === 'photo')
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((m) => this.svc.photoUrl(m.storage_path))
      .filter((u): u is string => !!u);
  });

  /** Recorrido 3D embebido, solo si es de un sitio permitido (también va al enlace «Ouvrir»). */
  readonly tourUrl = computed(() => {
    const p = this.property();
    return p ? tourEmbed(p) : null;
  });

  readonly planUrl = computed(() => {
    const m = this.property()?.property_media.find((x) => x.media_type === 'floor_plan');
    return m ? this.svc.photoUrl(m.storage_path) : null;
  });

  /**
   * Habitaciones medidas en el escaneo 3D. Marca la superficie como medida
   * (es la suma de estas, nunca un valor tecleado) y titula la tabla.
   */
  readonly measuredRooms = computed(() => this.property()?.property_dimensions.length ?? 0);
  /** La maqueta necesita al menos una habitación con medidas utilizables. */
  readonly hasModel = computed(() =>
    (this.property()?.property_dimensions ?? []).some((d) => (d.width && d.length) || d.area),
  );

  /** Pestañas que existen para esta propiedad, en orden fijo. */
  readonly views = computed<View[]>(() => {
    const v: View[] = [];
    if (this.photos().length) v.push('fotos');
    if (this.tourUrl()) v.push('tour');
    if (this.hasModel()) v.push('maqueta');
    if (this.planUrl()) v.push('plano');
    return v;
  });
  readonly tabIndex = computed(() => Math.max(0, this.views().indexOf(this.tab())));

  readonly dimCols = ['room', 'width', 'length', 'area'];
  /** Filas ya formateadas en el idioma activo (formatNumber lee un signal). */
  readonly dimRows = computed(() =>
    (this.property()?.property_dimensions ?? []).map((d, i) => {
      const u = d.unit || 'm';
      const area = d.area ?? (d.width && d.length ? d.width * d.length : null);
      return {
        i,
        name: d.room_name,
        w: d.width != null ? `${formatNumber(d.width)} ${u}` : '—',
        l: d.length != null ? `${formatNumber(d.length)} ${u}` : '—',
        a: area != null ? `${formatNumber(area)} ${u}²` : '—',
      };
    }),
  );
  readonly dimTotal = computed(() => {
    const dims = this.property()?.property_dimensions ?? [];
    const sum = dims.reduce((s, d) => s + (d.area ?? (d.width && d.length ? d.width * d.length : 0)), 0);
    return `${formatNumber(sum)} ${dims[0]?.unit || 'm'}²`;
  });

  readonly price = computed(() => formatCAD(this.property()?.price ?? null));
  readonly areaText = computed(() => {
    const p = this.property();
    if (p?.area == null) return '—';
    return `${formatNumber(p.area, Number.isInteger(p.area) ? 0 : 1)} m²`;
  });
  readonly address = computed(() => {
    const p = this.property();
    return p ? buildAddress(p) : '';
  });
  /** Clave, no texto: se traduce en la plantilla para seguir al idioma activo. */
  readonly typeKey = computed(() => {
    const type = this.property()?.property_type;
    return type ? propertyTypeKey(type) : '';
  });

  /** Estado de la visita: mismo color por significado que el escáner y la administración. */
  readonly statusChip = scanStatusChip;
  readonly statusKey = scanStatusKey;

  /** Fecha + hora de la visita en el idioma activo. */
  whenVisit(iso: string | null): string {
    return formatDateTime(iso);
  }

  ngOnInit(): void {
    // paramMap emite en la carga inicial y en cada cambio de :id (p. ej. al abrir
    // una propiedad cercana, donde el router reutiliza el componente).
    this.route.paramMap.subscribe((pm) => void this.load(pm.get('id') ?? ''));
  }

  onTab(i: number): void {
    const v = this.views()[i];
    if (v) this.tab.set(v);
  }

  /** Desde la tabla: resalta la habitación y la enseña en la maqueta. */
  showRoom(i: number): void {
    this.room.set(this.room() === i ? null : i);
    if (this.tab() !== 'maqueta') this.tab.set('maqueta');
    this.viewer()?.nativeElement.scrollIntoView({ behavior: this.reduced ? 'auto' : 'smooth', block: 'start' });
  }

  goPhoto(i: number): void {
    const n = this.photos().length;
    const k = Math.max(0, Math.min(n - 1, i));
    this.photoIndex.set(k);
    const track = this.gal()?.nativeElement;
    track?.scrollTo({ left: k * track.clientWidth, behavior: this.reduced ? 'auto' : 'smooth' });
  }

  onGalScroll(): void {
    const t = this.gal()?.nativeElement;
    if (t && t.clientWidth) this.photoIndex.set(Math.round(t.scrollLeft / t.clientWidth));
  }

  fullscreen(el: HTMLElement): void {
    void el.requestFullscreen?.();
  }

  reintentar(): void {
    void this.load(this.idActual);
  }

  private async load(id: string): Promise<void> {
    const n = ++this.carga;
    this.idActual = id;
    // Estado limpio para la nueva propiedad (también al abrir una cercana).
    this.loading.set(true);
    this.loadError.set(false);
    this.property.set(null);
    this.visit.set(null);
    this.nearby.set([]);
    this.nearbyShown.set(6);
    this.photoIndex.set(0);
    this.room.set(null);
    this.mapBig.set(false);
    this.confirmandoRetiro.set(false);
    window.scrollTo({ top: 0 });

    let p: PropertyDetail | null;
    try {
      p = await this.svc.getById(id);
    } catch {
      if (n !== this.carga) return;
      this.loadError.set(true);
      this.loading.set(false);
      // El título del error toma el foco: así se anuncia y Tab lleva a «Réessayer».
      this.enfocar(() => this.tituloError()?.nativeElement);
      return;
    }
    if (n !== this.carga) return;

    // La ficha se muestra en cuanto llega la propiedad; la visita y las
    // cercanas se cargan después, en paralelo, sin retrasarla.
    this.property.set(p);
    this.loading.set(false);
    if (!p) return;

    // Pestaña inicial: el recorrido 3D es lo más informativo; si no, fotos;
    // luego la maqueta; como último recurso, el plano.
    const v = this.views();
    this.tab.set(v.includes('tour') ? 'tour' : v[0] ?? 'fotos');

    // Visita de escaneo del propietario (RLS decide si es visible). Un
    // visitante sin sesión no ve ninguna: ni se pregunta.
    const visita = this.auth.isAuthenticated()
      ? this.scan.getVisitForProperty(p.id).catch(() => null)
      : Promise.resolve(null);
    // Propiedades cercanas disponibles.
    const cercanas = this.svc.nearby(p).catch((): PropertyCard[] => []);

    void visita.then((x) => { if (n === this.carga) this.visit.set(x); });
    void cercanas.then((x) => { if (n === this.carga) this.nearby.set(x); });
  }

  showMoreNearby(): void {
    this.nearbyShown.update((n) => n + 6);
  }

  // --- Retirar el anuncio ("eliminar") y volver a publicarlo ---

  pedirRetiro(): void {
    this.confirmandoRetiro.set(true);
    this.enfocar(() => this.host.nativeElement.querySelector<HTMLElement>('[data-foco]'));
  }

  cancelarRetiro(): void {
    this.confirmandoRetiro.set(false);
    this.enfocar(() => this.btnRetirar()?.nativeElement);
  }

  /** El botón pulsado desaparece: el foco pasa al aviso de anuncio retirado. */
  async retirar(): Promise<void> {
    if (!(await this.cambiarEstado('inactiva', 'property.detail.retire.done'))) return;
    this.confirmandoRetiro.set(false);
    this.enfocar(() => this.host.nativeElement.querySelector<HTMLElement>('[data-foco]'));
  }

  /** El aviso desaparece: el foco vuelve a "Retirer l'annonce", que reaparece. */
  async republicar(): Promise<void> {
    if (!(await this.cambiarEstado('disponible', 'property.detail.retire.republished'))) return;
    this.enfocar(() => this.btnRetirar()?.nativeElement);
  }

  /**
   * Escribe el estado y lo refleja en la ficha. El acierto se anuncia con una
   * notificación (su propia región viva); el fallo, con una urgente.
   */
  private async cambiarEstado(status: PropertyStatus, okKey: string): Promise<boolean> {
    const p = this.property();
    if (!p || this.cambiando()) return false;
    this.cambiando.set(true);
    try {
      if (!(await this.svc.cambiarEstado(p.id, status))) {
        this.falloEstado(null);
        return false;
      }
      this.property.update((x) => (x && x.id === p.id ? { ...x, status } : x));
      this.snack.open(this.i18n.translate(okKey));
      return true;
    } catch (e) {
      this.falloEstado(e);
      return false;
    } finally {
      this.cambiando.set(false);
    }
  }

  private falloEstado(e: unknown): void {
    const raw = e ? errorMessage(e, '') : '';
    this.snack.open(raw || this.i18n.translate('common.genericError'), this.i18n.translate('common.close'), {
      panelClass: 'snack--error',
      politeness: 'assertive',
      duration: 8000,
    });
  }

  private enfocar(el: () => HTMLElement | null | undefined): void {
    afterNextRender(() => el()?.focus(), { injector: this.injector });
  }
}
