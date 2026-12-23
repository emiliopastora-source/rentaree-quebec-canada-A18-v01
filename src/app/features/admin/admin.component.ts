import { Component, OnInit, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectChange, MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ScanService, ScanRequestFull } from '../scanning/scan.service';
import { scanStatusChip, scanStatusKey } from '../scanning/scan-status';
import { AppHeaderComponent } from '../../core/layout/app-header.component';
import { AvatarComponent } from '../../core/layout/avatar.component';
import { AuthService } from '../../core/auth/auth.service';
import { Profile, UserRole, ScanStatus } from '../../core/models/database.types';
import { buildAddress, formatDateTime } from '../../core/util/format';
import { errorMessage } from '../../core/util/errors';
import { ScheduleDialogComponent, ScheduleDialogData, ScheduleDialogResult } from './schedule-dialog.component';
import { ModoUsuario, UserDialogComponent, UserDialogData, UserDialogResult } from './user-dialog.component';
import { RegistroAdminComponent } from './registro.component';

const ROLES: UserRole[] = ['cliente', 'escaner', 'administrador'];

type FiltroEstado = 'todos' | 'activos' | 'inactivos';
/** Cómo se presentan los usuarios: tarjetas (por defecto) o la tabla. */
type VistaUsuarios = 'tarjetas' | 'lista';

/** Acuse de cada resultado del diálogo de usuario. Los «…SinFoto» se avisan como error. */
const ACUSES: Record<UserDialogResult, string> = {
  creado: 'admin.saved.created',
  guardado: 'admin.saved.updated',
  desactivado: 'admin.saved.deactivated',
  activado: 'admin.saved.activated',
  creadoSinFoto: 'admin.saved.createdNoPhoto',
  guardadoSinFoto: 'admin.saved.updatedNoPhoto',
};

@Component({
  selector: 'app-admin',
  imports: [
    RouterLink, TranslocoDirective, AppHeaderComponent, AvatarComponent, RegistroAdminComponent,
    MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatTableModule, MatTabsModule,
  ],
  template: `
    <ng-container *transloco="let t">
    <app-header />

    <main id="main" class="wrap page">
      <header class="pg-h">
        <div>
          <span class="eyebrow">{{ t('admin.eyebrow') }}</span>
          <h1>{{ t('admin.title') }}</h1>
          <p>{{ t('admin.lead') }}</p>
        </div>
      </header>

      <div role="alert">
        @if (errorKey() || errorText(); as _) {
          <p class="msg msg--error">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
              aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>
            @if (errorKey(); as key) { {{ t(key) }} } @else { {{ errorText() }} }
          </p>
        }
      </div>

      <section class="card kpis" [attr.aria-label]="t('admin.kpi.label')">
        <div class="kpi kpi--hero">
          <span class="kpi__lb">{{ t('admin.kpi.unassigned') }}</span>
          <span class="kpi__v">{{ loading() ? '—' : unassignedCount() }}</span>
          <span class="kpi__s">{{ t('admin.kpi.unassignedHint') }}</span>
        </div>
        <div class="kpi">
          <span class="kpi__lb">{{ t('admin.kpi.requests') }}</span>
          <span class="kpi__v">{{ loading() ? '—' : requests().length }}</span>
        </div>
        <div class="kpi">
          <span class="kpi__lb">{{ t('admin.kpi.scheduled') }}</span>
          <span class="kpi__v">{{ loading() ? '—' : scheduledCount() }}</span>
        </div>
        <div class="kpi">
          <span class="kpi__lb">{{ t('admin.kpi.done') }}</span>
          <span class="kpi__v">{{ loading() ? '—' : doneCount() }}</span>
        </div>
      </section>

      <!-- mat-tab-group implementa el patrón completo de pestañas (aria-selected,
           aria-controls, tabindex móvil, flechas). Sin animación de deslizamiento:
           se cambia de pestaña muchas veces y el contenido no "viaja". -->
      <mat-tab-group class="tabs" animationDuration="0ms" mat-align-tabs="start" [mat-stretch-tabs]="false"
        [aria-label]="t('admin.title')">
        <mat-tab>
          <ng-template mat-tab-label>
            {{ t('admin.tabs.scans') }}
            <span class="count tnum">{{ requests().length }}</span>
          </ng-template>
          <ng-template matTabContent>
            <section class="card tbl">
              <div class="card__h">
                <div>
                  <h2>{{ t('admin.scans.title') }}</h2>
                  <p class="muted">{{ t('admin.scans.lead') }}</p>
                </div>
              </div>

              @if (loading()) {
                <p class="state">{{ t('common.loading') }}</p>
              } @else if (requests().length === 0) {
                <p class="state">{{ t('admin.scans.empty') }}</p>
              } @else {
                <!-- La tabla desborda en móvil: la zona de scroll tiene que ser
                     enfocable para recorrerla con el teclado (WCAG 2.1.1). -->
                <div class="scroller tools-dense" tabindex="0" role="region" [attr.aria-label]="t('admin.scans.title')">
                  <table mat-table class="t t--scans t-stack" [dataSource]="requests()" [trackBy]="byId">
                    <ng-container matColumnDef="property" sticky>
                      <th mat-header-cell *matHeaderCellDef>{{ t('admin.scans.property') }}</th>
                      <td mat-cell *matCellDef="let r">
                        <span class="exp tnum">{{ r.properties.expediente }}</span>
                        <a class="addr" [routerLink]="['/propiedad', r.property_id]">{{ addr(r) }}</a>
                      </td>
                    </ng-container>

                    <ng-container matColumnDef="status">
                      <th mat-header-cell *matHeaderCellDef>{{ t('admin.scans.status') }}</th>
                      <td mat-cell *matCellDef="let r">
                        <span [class]="chipFor(r.status)">{{ t(statusKey(r.status)) }}</span>
                      </td>
                    </ng-container>

                    <ng-container matColumnDef="scanner">
                      <th mat-header-cell *matHeaderCellDef>{{ t('admin.scans.scanner') }}</th>
                      <td mat-cell *matCellDef="let r" class="t-full">
                        <!-- Cada control repetido lleva su nombre: sin él, el lector
                             anuncia seis «lista desplegable» iguales. Guarda al
                             instante; el acuse sale en una notificación. -->
                        <span class="cell-lb" aria-hidden="true">{{ t('admin.scans.scanner') }}</span>
                        <mat-form-field class="cell-f">
                          <mat-select [value]="r.scanner_id ?? ''" (selectionChange)="assign(r, $event)"
                            [aria-label]="t('admin.scans.scannerFor', { exp: r.properties.expediente })">
                            <mat-option value="">{{ t('admin.scans.unassigned') }}</mat-option>
                            @for (s of scanners(); track s.id) {
                              <!-- Un escáner desactivado sigue en la lista (puede tener
                                   visitas asignadas), pero ya no se le asignan más. -->
                              <mat-option [value]="s.id" [disabled]="!s.active">
                                {{ s.first_name }} {{ s.last_name }}@if (!s.active) { ({{ t('admin.users.inactive') }}) }
                              </mat-option>
                            }
                          </mat-select>
                        </mat-form-field>
                      </td>
                    </ng-container>

                    <ng-container matColumnDef="schedule">
                      <th mat-header-cell *matHeaderCellDef>{{ t('admin.scans.schedule') }}</th>
                      <td mat-cell *matCellDef="let r" class="t-full">
                        <span class="cell-lb" aria-hidden="true">{{ t('admin.scans.schedule') }}</span>
                        <button mat-stroked-button type="button" class="when" (click)="openSchedule(r)">
                          <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>
                          <span class="sr-only">{{ t('admin.scans.scheduleFor', { exp: r.properties.expediente }) }} :</span>
                          @if (r.scheduled_at) {
                            <span class="tnum">{{ when(r.scheduled_at) }}</span>
                          } @else {
                            {{ t('admin.scans.plan') }}
                          }
                        </button>
                      </td>
                    </ng-container>

                    <tr mat-header-row *matHeaderRowDef="scanCols"></tr>
                    <tr mat-row *matRowDef="let row; columns: scanCols"></tr>
                  </table>
                </div>
              }
            </section>
          </ng-template>
        </mat-tab>

        <mat-tab>
          <ng-template mat-tab-label>
            {{ t('admin.tabs.users') }}
            <span class="count tnum">{{ profiles().length }}</span>
          </ng-template>
          <ng-template matTabContent>
            <section class="card tbl">
              <div class="card__h">
                <div>
                  <h2>{{ t('admin.users.title') }}</h2>
                  <p class="muted">{{ t('admin.users.lead') }}</p>
                </div>
                <button mat-flat-button type="button" class="new" (click)="openUser(null)">
                  <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
                  {{ t('admin.users.new') }}
                </button>
              </div>
              <div class="u-tools tools-dense">
                <mat-form-field class="search" subscriptSizing="dynamic">
                  <svg matIconPrefix class="i search__i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
                  <input matInput type="search" enterkeyhint="search" autocomplete="off"
                    [attr.aria-label]="t('admin.users.search')" [placeholder]="t('admin.users.search')"
                    [value]="query()" (input)="query.set($any($event.target).value)" />
                </mat-form-field>
                <mat-button-toggle-group class="estado" hideSingleSelectionIndicator
                  [value]="estado()" (change)="estado.set($event.value)" [attr.aria-label]="t('admin.users.filter')">
                  <mat-button-toggle value="todos">
                    {{ t('admin.users.filterAll') }} <span class="count tnum">{{ profiles().length }}</span>
                  </mat-button-toggle>
                  <mat-button-toggle value="activos">
                    {{ t('admin.users.filterActive') }} <span class="count tnum">{{ activeCount() }}</span>
                  </mat-button-toggle>
                  <mat-button-toggle value="inactivos">
                    {{ t('admin.users.filterInactive') }} <span class="count tnum">{{ profiles().length - activeCount() }}</span>
                  </mat-button-toggle>
                </mat-button-toggle-group>
                <mat-button-toggle-group class="view" hideSingleSelectionIndicator
                  [value]="vistaUsuarios()" (change)="vistaUsuarios.set($event.value)" [attr.aria-label]="t('admin.users.view.label')">
                  <mat-button-toggle value="tarjetas">
                    <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
                      <rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/>
                      <rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>
                    </svg>
                    {{ t('admin.users.view.cards') }}
                  </mat-button-toggle>
                  <mat-button-toggle value="lista">
                    <svg class="i" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>
                    </svg>
                    {{ t('admin.users.view.list') }}
                  </mat-button-toggle>
                </mat-button-toggle-group>
              </div>

              @if (loading()) {
                <p class="state">{{ t('common.loading') }}</p>
              } @else if (vistaUsuarios() === 'tarjetas') {
                <!-- Tarjetas: lo mismo que la tabla (rol al instante, ficha), con un
                     h3 por persona para recorrerlas por encabezados. -->
                <ul class="ucards tools-dense" role="list">
                  @for (p of filteredProfiles(); track p.id) {
                    <li class="ucard" [class.ucard--off]="!p.active">
                      <div class="ucard__h">
                        <app-avatar [perfil]="p" [size]="48" />
                        <div class="ucard__id">
                          <h3 class="ucard__n">{{ p.first_name }} {{ p.last_name }}</h3>
                          <div class="ucard__chips">
                            <span [class]="p.active ? 'chip chip--ok' : 'chip chip--bad'">
                              {{ t(p.active ? 'admin.users.active' : 'admin.users.inactive') }}
                            </span>
                            @if (isMe(p)) { <span class="chip chip--nodot">{{ t('admin.users.you') }}</span> }
                          </div>
                        </div>
                      </div>
                      <dl class="ucard__dl">
                        <div><dt>{{ t('admin.users.email') }}</dt><dd>{{ p.email }}</dd></div>
                        <div><dt>{{ t('admin.users.phone') }}</dt><dd class="tnum">{{ p.phone || '—' }}</dd></div>
                      </dl>
                      <div class="ucard__f">
                        <!-- Como en la tabla: el propio rol no se cambia aquí (lo impide de verdad el trigger). -->
                        <mat-form-field class="ucard__role">
                          <mat-label>{{ t('admin.users.role') }}</mat-label>
                          <mat-select [value]="p.role" (selectionChange)="changeRole(p, $event)" [disabled]="isMe(p)"
                            [aria-label]="t('admin.users.roleFor', { name: p.first_name + ' ' + p.last_name })">
                            @for (role of roles; track role) {
                              <mat-option [value]="role">{{ t('roles.' + role) }}</mat-option>
                            }
                          </mat-select>
                          @if (isMe(p)) { <mat-hint>{{ t('admin.users.selfNote') }}</mat-hint> }
                        </mat-form-field>
                        <button mat-stroked-button type="button" class="open" (click)="openUser(p)"
                          [attr.aria-label]="t('admin.users.openFor', { name: p.first_name + ' ' + p.last_name })">
                          {{ t('admin.users.open') }}
                        </button>
                      </div>
                    </li>
                  }
                </ul>
                @if (filteredProfiles().length === 0) {
                  <p class="state">{{ t('admin.users.noMatch') }}</p>
                }
              } @else {
                <div class="scroller tools-dense" tabindex="0" role="region" [attr.aria-label]="t('admin.users.title')">
                  <table mat-table class="t t--users t-stack" [dataSource]="filteredProfiles()" [trackBy]="byId">
                    <ng-container matColumnDef="name" sticky>
                      <th mat-header-cell *matHeaderCellDef>{{ t('admin.users.name') }}</th>
                      <td mat-cell *matCellDef="let p">
                        <span class="name">{{ p.first_name }} {{ p.last_name }}</span>
                        @if (isMe(p)) { <span class="chip chip--nodot">{{ t('admin.users.you') }}</span> }
                      </td>
                    </ng-container>

                    <ng-container matColumnDef="status">
                      <th mat-header-cell *matHeaderCellDef>{{ t('admin.users.status') }}</th>
                      <td mat-cell *matCellDef="let p">
                        <span [class]="p.active ? 'chip chip--ok' : 'chip chip--bad'">
                          {{ t(p.active ? 'admin.users.active' : 'admin.users.inactive') }}
                        </span>
                      </td>
                    </ng-container>

                    <ng-container matColumnDef="email">
                      <th mat-header-cell *matHeaderCellDef>{{ t('admin.users.email') }}</th>
                      <td mat-cell *matCellDef="let p" class="muted t-full">
                        <span class="cell-lb" aria-hidden="true">{{ t('admin.users.email') }}</span>{{ p.email }}
                      </td>
                    </ng-container>

                    <ng-container matColumnDef="phone">
                      <th mat-header-cell *matHeaderCellDef>{{ t('admin.users.phone') }}</th>
                      <td mat-cell *matCellDef="let p" class="tnum t-full">
                        <span class="cell-lb" aria-hidden="true">{{ t('admin.users.phone') }}</span>{{ p.phone || '—' }}
                      </td>
                    </ng-container>

                    <ng-container matColumnDef="role">
                      <th mat-header-cell *matHeaderCellDef>{{ t('admin.users.role') }}</th>
                      <td mat-cell *matCellDef="let p" class="t-full">
                        <!-- El propio rol no se cambia desde aquí: un administrador
                             que se degradara se quedaría fuera de este panel. Es
                             solo UX; quien lo impide de verdad es el trigger. -->
                        <span class="cell-lb" aria-hidden="true">{{ t('admin.users.role') }}</span>
                        <mat-form-field class="cell-f">
                          <mat-select [value]="p.role" (selectionChange)="changeRole(p, $event)" [disabled]="isMe(p)"
                            [aria-label]="t('admin.users.roleFor', { name: p.first_name + ' ' + p.last_name })">
                            @for (role of roles; track role) {
                              <mat-option [value]="role">{{ t('roles.' + role) }}</mat-option>
                            }
                          </mat-select>
                          @if (isMe(p)) { <mat-hint>{{ t('admin.users.selfNote') }}</mat-hint> }
                        </mat-form-field>
                      </td>
                    </ng-container>

                    <ng-container matColumnDef="actions">
                      <th mat-header-cell *matHeaderCellDef><span class="sr-only">{{ t('admin.users.actions') }}</span></th>
                      <td mat-cell *matCellDef="let p" class="t-full">
                        <!-- El nombre accesible empieza por el texto visible (WCAG 2.5.3). -->
                        <button mat-stroked-button type="button" class="open" (click)="openUser(p)"
                          [attr.aria-label]="t('admin.users.openFor', { name: p.first_name + ' ' + p.last_name })">
                          {{ t('admin.users.open') }}
                        </button>
                      </td>
                    </ng-container>

                    <tr mat-header-row *matHeaderRowDef="userCols"></tr>
                    <tr mat-row *matRowDef="let row; columns: userCols" [class.row--off]="!row.active"></tr>
                  </table>
                  @if (filteredProfiles().length === 0) {
                    <p class="state">{{ t('admin.users.noMatch') }}</p>
                  }
                </div>
              }
            </section>
          </ng-template>
        </mat-tab>

        <mat-tab>
          <ng-template mat-tab-label>{{ t('admin.tabs.log') }}</ng-template>
          <!-- Se crea al abrir la pestaña y se destruye al dejarla: cada visita lee el registro de nuevo. -->
          <ng-template matTabContent>
            <app-registro-admin [perfiles]="profiles()" [yo]="auth.profile()?.id ?? null" />
          </ng-template>
        </mat-tab>
      </mat-tab-group>
    </main>
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; min-height: 100dvh; }
    .page { padding-bottom: var(--s7); display: flex; flex-direction: column; gap: var(--s4); }
    .pg-h { padding-bottom: 0; }
    .state { padding: var(--s6) var(--s4); text-align: center; color: var(--ink3); }

    .count {
      display: inline-grid; place-items: center; min-width: 22px; height: 20px; margin-left: var(--s2);
      padding-inline: 6px; border-radius: var(--pill); background: var(--linen); color: var(--ink2);
      font-size: var(--fs-micro); font-weight: 700;
    }
    .tabs { margin-top: var(--s2); }
    .tbl { margin-top: var(--s4); overflow: clip; }
    .tbl .card__h { align-items: flex-end; padding-bottom: var(--s4); }
    .tbl .card__h .muted { margin-top: var(--s1); font-size: var(--fs-sm); }
    .scroller { border-radius: 0 0 var(--r) var(--r); border-top: 1px solid var(--line); }

    .t { width: 100%; }
    .t--scans { min-width: 820px; }
    .t--users { min-width: 980px; }
    .t th { white-space: nowrap; }
    .t td { padding-block: var(--s2); vertical-align: middle; }
    /* La columna fija se separa del resto con una línea al desplazar (solo
       en tabla; en móvil las filas son tarjetas). */
    @media (min-width: 760px) {
      .t .mat-mdc-table-sticky-border-elem-left { border-right: 1px solid var(--line); }
    }

    .exp { display: block; font-size: var(--fs-micro); font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--ink3); }
    .addr { font-weight: 600; color: var(--ink); text-decoration: none; }
    .addr:focus-visible { text-decoration: underline; }
    .name { font-weight: 600; margin-right: var(--s2); }
    .cell-f { width: 230px; }
    .when { white-space: nowrap; }
    .when .i { width: 18px; height: 18px; margin-right: var(--s2); }

    .search { width: min(100%, 300px); }
    .search__i { margin-inline: 12px 4px; color: var(--ink3); }
    .new { flex: none; }
    .new .i { width: 18px; height: 18px; margin-right: var(--s1); }
    .u-tools {
      display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2) var(--s4);
      padding: 0 var(--s5) var(--s4);
    }
    /* El botón del filtro tiene line-height igual a su altura: el contador lo hereda. */
    .estado .count { margin-left: var(--s1); line-height: 1; vertical-align: 1px; }
    .row--off .name { color: var(--ink3); }
    .open { white-space: nowrap; }

    /* Selector Vignettes / Liste, a la derecha de la barra. */
    .view { margin-left: auto; }
    .view .i { width: 17px; height: 17px; margin-right: 6px; vertical-align: -4px; }

    /* Tarjetas de usuario. */
    .ucards {
      list-style: none; margin: 0; padding: var(--s4) var(--s5) var(--s5);
      display: grid; gap: var(--s3); grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      border-top: 1px solid var(--line);
    }
    .ucard {
      display: flex; flex-direction: column; gap: var(--s3); min-width: 0;
      padding: var(--s4); border: 1px solid var(--line); border-radius: var(--r); background: var(--bg);
    }
    .ucard__h { display: flex; align-items: center; gap: var(--s3); min-width: 0; }
    .ucard__id { display: flex; flex-direction: column; gap: var(--s1); min-width: 0; }
    .ucard__n { font-size: var(--fs-h3); font-weight: 600; line-height: 1.1; overflow-wrap: anywhere; }
    .ucard--off .ucard__n { color: var(--ink3); }
    .ucard__chips { display: flex; flex-wrap: wrap; gap: var(--s1); }
    .ucard__dl { display: grid; margin: 0; border-top: 1px solid var(--line); }
    .ucard__dl div { display: grid; gap: 2px; padding: var(--s2) 0; border-bottom: 1px solid var(--line); }
    .ucard__dl dt { font-size: var(--fs-xs); color: var(--ink3); }
    .ucard__dl dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
    .ucard__f { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--s2); margin-top: auto; }
    .ucard__role { flex: 1 1 150px; }
    .ucard__f .open { flex: 1 1 auto; }

    @media (hover: hover) and (pointer: fine) {
      .addr:hover { color: var(--bronze-d); text-decoration: underline; }
    }
    @media (hover: hover) and (pointer: fine) and (min-width: 760px) {
      .t tr.mat-mdc-row:hover td { background: var(--cream); }
    }
    @media (max-width: 639px) {
      .search { width: 100%; }
      .tbl .card__h { flex-wrap: wrap; }
      .estado, .view { width: 100%; }
      .estado mat-button-toggle, .view mat-button-toggle { flex: 1; }
      .ucards { padding-inline: var(--s4); grid-template-columns: 1fr; }
    }
    /* En móvil la tabla se apila en tarjetas (.t-stack, styles.scss). */
    @media (max-width: 759px) {
      .scroller { overflow: visible; }
      .t--scans, .t--users { min-width: 0; }
      .cell-f { width: 100%; }
      .when { max-width: 100%; height: auto; min-height: var(--touch); white-space: normal; text-align: left; }
      .open { width: 100%; }
    }
  `],
})
export class AdminComponent implements OnInit {
  private readonly svc = inject(ScanService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly i18n = inject(TranslocoService);
  protected readonly auth = inject(AuthService);

  readonly roles = ROLES;
  readonly scanCols = ['property', 'status', 'scanner', 'schedule'];
  readonly userCols = ['name', 'status', 'email', 'phone', 'role', 'actions'];

  readonly requests = signal<ScanRequestFull[]>([]);
  readonly profiles = signal<Profile[]>([]);
  readonly loading = signal(true);
  /** Búsqueda en la tabla de usuarios (nombre, correo o teléfono). */
  readonly query = signal('');
  /** Filtro por estado de acceso. */
  readonly estado = signal<FiltroEstado>('todos');
  /** Presentación de la lista de usuarios; cada visita empieza en tarjetas. */
  readonly vistaUsuarios = signal<VistaUsuarios>('tarjetas');

  // Claves de traducción; el texto crudo solo para errores de Supabase sin clave.
  readonly errorKey = signal<string | null>(null);
  readonly errorText = signal<string | null>(null);

  readonly scanners = computed(() =>
    this.profiles().filter((p) => p.role === 'escaner' || p.role === 'administrador'),
  );
  readonly unassignedCount = computed(
    () => this.requests().filter((r) => !r.scanner_id && r.status !== 'cancelado' && r.status !== 'completado').length,
  );
  readonly scheduledCount = computed(() => this.requests().filter((r) => r.status === 'agendado').length);
  readonly doneCount = computed(() => this.requests().filter((r) => r.status === 'completado').length);

  readonly activeCount = computed(() => this.profiles().filter((p) => p.active).length);

  readonly filteredProfiles = computed(() => {
    const q = this.query().trim().toLocaleLowerCase();
    const estado = this.estado();
    return this.profiles().filter(
      (p) =>
        (estado === 'todos' || p.active === (estado === 'activos')) &&
        (!q || [p.first_name, p.last_name, p.email, p.phone].some((v) => v?.toLocaleLowerCase().includes(q))),
    );
  });

  /** Las filas se conservan al recargar: el select que se acaba de usar no se recrea. */
  readonly byId = (_: number, row: { id: string }) => row.id;

  async ngOnInit(): Promise<void> {
    this.loading.set(true);
    try {
      const [reqs, profs] = await Promise.all([this.svc.listRequests(), this.svc.listProfiles()]);
      this.requests.set(reqs);
      this.profiles.set(profs);
    } catch (e) {
      this.showError(e, 'admin.errors.load');
    } finally {
      this.loading.set(false);
    }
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

  when(iso: string | null): string {
    return formatDateTime(iso);
  }

  isMe(p: Profile): boolean {
    return p.id === this.auth.profile()?.id;
  }

  /**
   * Guarda al instante. assignScanner() escribe a la vez, en una transacción,
   * scan_requests.scanner_id y properties.scanned_by: esa columna es la que da
   * permiso de edición al escáner vía RLS, así que las dos se mueven juntas.
   */
  async assign(r: ScanRequestFull, ev: MatSelectChange): Promise<void> {
    try {
      await this.svc.assignScanner(r.id, (ev.value as string) || null);
      this.requests.set(await this.svc.listRequests());
      this.ack('admin.saved.assign');
    } catch (e) {
      // El select ya muestra la opción elegida: se devuelve a la guardada.
      ev.source.value = r.scanner_id ?? '';
      this.fail(e, 'admin.errors.assign');
    }
  }

  async openSchedule(r: ScanRequestFull): Promise<void> {
    const ref = this.dialog.open<ScheduleDialogComponent, ScheduleDialogData, ScheduleDialogResult>(
      ScheduleDialogComponent,
      {
        data: { expediente: r.properties.expediente, address: this.addr(r), scheduledAt: r.scheduled_at },
        width: 'min(480px, calc(100vw - 32px))',
        maxWidth: '100vw',
        // Al título, no al primer campo: en el teléfono abriría el teclado.
        autoFocus: 'first-heading',
      },
    );
    const res = await firstValueFrom(ref.afterClosed());
    if (!res) return;
    try {
      await this.svc.schedule(r.id, res.iso);
      this.requests.set(await this.svc.listRequests());
      this.ack('admin.saved.schedule');
    } catch (e) {
      this.fail(e, 'admin.errors.schedule');
    }
  }

  async changeRole(p: Profile, ev: MatSelectChange): Promise<void> {
    try {
      await this.svc.setRole(p.id, ev.value as UserRole);
      this.profiles.set(await this.svc.listProfiles());
      this.ack('admin.saved.role');
    } catch (e) {
      ev.source.value = p.role;
      this.fail(e, 'admin.errors.role');
    }
  }

  /**
   * Ficha de un usuario (consultar, modificar, desactivar) o alta de uno nuevo
   * con p = null. Las escrituras las hace el diálogo; aquí solo se recarga la
   * lista y se confirma el resultado.
   */
  async openUser(p: Profile | null, modo: ModoUsuario = p ? 'ver' : 'crear'): Promise<void> {
    const ref = this.dialog.open<UserDialogComponent, UserDialogData, UserDialogResult>(UserDialogComponent, {
      data: { perfil: p, modo, yo: this.auth.profile()?.id ?? null },
      width: 'min(560px, calc(100vw - 32px))',
      maxWidth: '100vw',
      // Al título, no al primer campo: en el teléfono abriría el teclado.
      autoFocus: 'first-heading',
    });
    const res = await firstValueFrom(ref.afterClosed());
    if (!res) return;
    if (res === 'creadoSinFoto' || res === 'guardadoSinFoto') this.fail(null, ACUSES[res]);
    else this.ack(ACUSES[res]);
    try {
      this.profiles.set(await this.svc.listProfiles());
      // Si el administrador editó su propia ficha, la cabecera y el idioma lo reflejan.
      if (p && this.isMe(p)) await this.auth.loadProfile(p.id);
    } catch (e) {
      this.showError(e, 'admin.errors.load');
    }
  }

  /** Acuse de una escritura sin botón de confirmar: sin él no se sabe si surtió efecto. */
  private ack(key: string): void {
    this.snack.open(this.i18n.translate(key));
  }

  /** Error de una escritura al instante: aviso urgente y algo más largo. */
  private fail(e: unknown, fallbackKey: string): void {
    const raw = errorMessage(e, '');
    this.snack.open(raw || this.i18n.translate(fallbackKey), this.i18n.translate('common.close'), {
      panelClass: 'snack--error',
      politeness: 'assertive',
      duration: 8000,
    });
  }

  /** Con mensaje de Supabase se muestra tal cual; sin él, la clave genérica. */
  private showError(e: unknown, fallbackKey: string): void {
    const raw = errorMessage(e, '');
    this.errorKey.set(raw ? null : fallbackKey);
    this.errorText.set(raw || null);
  }
}
