import { Component, ElementRef, Injector, OnInit, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AuditoriaAdmin, Profile } from '../../core/models/database.types';
import { buildAddress, formatDateTime } from '../../core/util/format';
import { AnuncioRegistro, PAGINA_REGISTRO, RegistroService } from './registro.service';

/** Un texto del registro: una clave que traduce la plantilla, o un texto tal cual (un nombre, un id). */
interface Texto {
  key?: string;
  texto?: string;
}

/** Un campo cambiado; de y a solo cuando se guardó su valor (rol, acceso, propietario, técnico). */
interface Cambio {
  campo: Texto;
  de?: Texto;
  a?: Texto;
}

interface FilaRegistro {
  id: number;
  creado: string;
  accionKey: string;
  actor: string;
  esYo: boolean;
  objetivo: { texto: string; exp?: string | null; enlace?: string };
  cambios: Cambio[];
  /** Acciones a medias que registró la Edge Function (el perfil o el bloqueo fallaron). */
  avisos: string[];
}

/** Lo que guardan la Edge Function y el trigger en detalle (ver la migración auditoria_admin). */
interface Detalle {
  campos?: Record<string, unknown>;
  role?: string;
  perfil?: boolean;
  ban?: boolean;
}

/** Campos con nombre traducido (admin.log.fields.*); otro, si apareciera, se muestra tal cual. */
const CAMPOS = new Set([
  'role', 'active', 'owner_id', 'scanned_by', 'first_name', 'last_name', 'phone', 'language', 'email', 'password',
  'avatar_path',
]);

/**
 * Pestaña «Journal» de /admin: el registro de acciones de administración
 * (auditoria_admin), las más recientes primero, de PAGINA_REGISTRO en
 * PAGINA_REGISTRO. Se crea al abrir la pestaña (matTabContent), así que cada
 * visita lo lee de nuevo. Los nombres salen de los perfiles que ya cargó /admin.
 */
@Component({
  selector: 'app-registro-admin',
  imports: [RouterLink, TranslocoDirective, MatButtonModule, MatTableModule],
  template: `
    <ng-container *transloco="let t">
    <section class="card tbl">
      <div class="card__h">
        <div>
          <h2>{{ t('admin.log.title') }}</h2>
          <p class="muted">{{ t('admin.log.lead') }}</p>
        </div>
      </div>

      @if (filas().length) {
        <div class="scroller tools-dense" tabindex="0" role="region" [attr.aria-label]="t('admin.log.title')">
          <table mat-table class="t t--log t-stack" [dataSource]="vista()" [trackBy]="porId">
            <ng-container matColumnDef="creado" sticky>
              <th mat-header-cell *matHeaderCellDef>{{ t('admin.log.when') }}</th>
              <td mat-cell *matCellDef="let f">
                <!-- Enfocable por código: tras «Voir plus», el foco pasa a la primera fila nueva. -->
                <time class="when tnum" tabindex="-1" [attr.datetime]="f.creado" [attr.data-id]="f.id">{{ fecha(f.creado) }}</time>
              </td>
            </ng-container>

            <ng-container matColumnDef="accion">
              <th mat-header-cell *matHeaderCellDef>{{ t('admin.log.action') }}</th>
              <td mat-cell *matCellDef="let f">
                <span class="accion">{{ t(f.accionKey) }}</span>
                @for (a of f.avisos; track a) { <span class="chip chip--bad">{{ t(a) }}</span> }
              </td>
            </ng-container>

            <ng-container matColumnDef="actor">
              <th mat-header-cell *matHeaderCellDef>{{ t('admin.log.by') }}</th>
              <td mat-cell *matCellDef="let f" class="t-full">
                <span class="cell-lb" aria-hidden="true">{{ t('admin.log.by') }}</span>
                {{ f.actor }}
                @if (f.esYo) { <span class="chip chip--nodot">{{ t('admin.users.you') }}</span> }
              </td>
            </ng-container>

            <ng-container matColumnDef="objetivo">
              <th mat-header-cell *matHeaderCellDef>{{ t('admin.log.target') }}</th>
              <td mat-cell *matCellDef="let f" class="t-full">
                <span class="cell-lb" aria-hidden="true">{{ t('admin.log.target') }}</span>
                @if (f.objetivo.enlace) {
                  <span class="exp tnum">{{ f.objetivo.exp }}</span>
                  <a class="addr" [routerLink]="f.objetivo.enlace">{{ f.objetivo.texto }}</a>
                } @else {
                  {{ f.objetivo.texto }}
                }
              </td>
            </ng-container>

            <ng-container matColumnDef="detalle">
              <th mat-header-cell *matHeaderCellDef>{{ t('admin.log.details') }}</th>
              <td mat-cell *matCellDef="let f" class="t-full">
                <span class="cell-lb" aria-hidden="true">{{ t('admin.log.details') }}</span>
                @if (f.cambios.length) {
                  <ul class="cambios">
                    @for (c of f.cambios; track $index) {
                      @let campo = c.campo.key ? t(c.campo.key) : c.campo.texto;
                      @let de = c.de ? (c.de.key ? t(c.de.key) : c.de.texto) : null;
                      @let a = c.a ? (c.a.key ? t(c.a.key) : c.a.texto) : null;
                      <li>
                        @if (de !== null && a !== null) {
                          <!-- La flecha se ve; el lector oye la frase («Rôle : de Client à Technicien»). -->
                          <span aria-hidden="true">{{ t('admin.log.change', { campo: campo, de: de, a: a }) }}</span>
                          <span class="sr-only">{{ t('admin.log.changeSr', { campo: campo, de: de, a: a }) }}</span>
                        } @else if (a !== null) {
                          {{ t('admin.log.set', { campo: campo, a: a }) }}
                        } @else {
                          {{ campo }}
                        }
                      </li>
                    }
                  </ul>
                } @else {
                  <span class="muted">—</span>
                }
              </td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="cols"></tr>
            <tr mat-row *matRowDef="let row; columns: cols"></tr>
          </table>
        </div>
      }

      <div class="pie">
        <!-- Región viva presente siempre; solo cambia su texto. -->
        <p class="pie__n tnum" role="status">
          {{ cargando() ? t('common.loading')
            : errorCarga() ? t('common.checkConnection')
            : total() ? t('admin.log.shown', { shown: filas().length, total: total() })
            : t('admin.log.empty') }}
        </p>
        <!-- Los botones no desaparecen mientras cargan (disabledInteractive): conservan el foco. -->
        @if (errorCarga()) {
          <button mat-stroked-button type="button" (click)="cargar()" [disabled]="cargando()" [disabledInteractive]="true">
            {{ t('common.retry') }}
          </button>
        } @else if (hayMas()) {
          <button mat-stroked-button type="button" (click)="mas()" [disabled]="cargandoMas()" [disabledInteractive]="true">
            {{ cargandoMas() ? t('common.loading') : t('admin.log.more') }}
          </button>
        }
      </div>
    </section>
    </ng-container>
  `,
  styles: [`
    :host { display: block; }
    .tbl { margin-top: var(--s4); overflow: clip; }
    .tbl .card__h { padding-bottom: var(--s4); }
    .tbl .card__h .muted { margin-top: var(--s1); font-size: var(--fs-sm); max-width: 70ch; }
    /* Sin esquinas propias: la tarjeta recorta, y debajo va el pie. */
    .scroller { border-radius: 0; border-top: 1px solid var(--line); }

    .t { width: 100%; }
    .t--log { min-width: 960px; }
    .t th { white-space: nowrap; }
    .t td { padding-block: var(--s3); vertical-align: top; }
    @media (min-width: 760px) {
      .t .mat-mdc-table-sticky-border-elem-left { border-right: 1px solid var(--line); }
    }

    .when { white-space: nowrap; color: var(--ink2); }
    .when:focus-visible { outline: 2px solid var(--bronze); outline-offset: 2px; border-radius: 2px; }
    .accion { font-weight: 600; margin-right: var(--s2); }
    .accion + .chip { margin-top: var(--s1); }
    .exp { display: block; font-size: var(--fs-micro); font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--ink3); }
    .addr { font-weight: 600; color: var(--ink); text-decoration: none; }
    .addr:focus-visible { text-decoration: underline; }
    .cambios { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }

    .pie {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s2) var(--s4);
      padding: var(--s4) var(--s5); border-top: 1px solid var(--line);
    }
    .pie__n { margin: 0; color: var(--ink3); font-size: var(--fs-sm); }
    .pie__n:empty { display: none; }

    @media (hover: hover) and (pointer: fine) {
      .addr:hover { color: var(--bronze-d); text-decoration: underline; }
    }
    @media (max-width: 759px) {
      .scroller { overflow: visible; }
      .t--log { min-width: 0; }
      /* La celda de Material recorta con «…»: en la tarjeta, la fecha baja de línea. */
      .when { white-space: normal; }
      .pie { padding-inline: var(--s4); }
      .pie button { width: 100%; }
    }
  `],
})
export class RegistroAdminComponent implements OnInit {
  private readonly svc = inject(RegistroService);
  private readonly snack = inject(MatSnackBar);
  private readonly i18n = inject(TranslocoService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);

  /** Los perfiles que ya cargó /admin: dan nombre a quien actúa y a quien recibe la acción. */
  readonly perfiles = input.required<Profile[]>();
  /** El administrador conectado, para marcar sus propias acciones. */
  readonly yo = input<string | null>(null);

  readonly cols = ['creado', 'accion', 'actor', 'objetivo', 'detalle'];

  readonly filas = signal<AuditoriaAdmin[]>([]);
  readonly total = signal(0);
  readonly anuncios = signal(new Map<string, AnuncioRegistro>());
  readonly cargando = signal(true);
  readonly cargandoMas = signal(false);
  readonly errorCarga = signal(false);

  readonly hayMas = computed(() => this.filas().length < this.total());

  readonly vista = computed<FilaRegistro[]>(() => {
    const nombres = new Map(this.perfiles().map((p) => [p.id, nombreDe(p)]));
    const nombre = (id: unknown): string =>
      typeof id === 'string' ? (nombres.get(id) ?? id.slice(0, 8)) : '—';
    const anuncios = this.anuncios();
    const yo = this.yo();

    return this.filas().map((f) => {
      const det = (f.detalle ?? {}) as Detalle;
      const valor = (campo: string, v: unknown): Texto => {
        if (v === null || v === undefined) return { texto: '—' };
        if (campo === 'role') return { key: `roles.${v}` };
        if (campo === 'active') return { key: v ? 'admin.users.active' : 'admin.users.inactive' };
        if (campo === 'owner_id' || campo === 'scanned_by') return { texto: nombre(v) };
        return { texto: String(v) };
      };
      const campo = (c: string): Texto => (CAMPOS.has(c) ? { key: `admin.log.fields.${c}` } : { texto: c });

      const cambios: Cambio[] = [];
      if (f.accion === 'crear_usuario' && det.role) cambios.push({ campo: campo('role'), a: valor('role', det.role) });
      for (const [c, v] of Object.entries(det.campos ?? {})) {
        const deA = v && typeof v === 'object' ? (v as { de?: unknown; a?: unknown }) : null;
        cambios.push(deA ? { campo: campo(c), de: valor(c, deA.de), a: valor(c, deA.a) } : { campo: campo(c) });
      }

      const avisos: string[] = [];
      if (det.perfil === false) avisos.push('admin.log.warn.profile');
      if (det.ban === false) avisos.push('admin.log.warn.ban');

      const anuncio = f.accion === 'editar_propiedad' ? anuncios.get(f.objetivo) : undefined;
      return {
        id: f.id,
        creado: f.creado,
        accionKey: `admin.log.actions.${f.accion}`,
        actor: nombre(f.actor),
        esYo: f.actor === yo,
        objetivo: anuncio
          ? { texto: buildAddress(anuncio), exp: anuncio.expediente, enlace: `/propiedad/${anuncio.id}` }
          : { texto: nombre(f.objetivo) },
        cambios,
        avisos,
      };
    });
  });

  readonly porId = (_: number, f: FilaRegistro) => f.id;

  ngOnInit(): void {
    void this.cargar();
  }

  fecha(iso: string): string {
    return formatDateTime(iso);
  }

  /**
   * Primera página. Si falla, el aviso y «Réessayer» se quedan hasta que una
   * carga salga bien, así el botón no desaparece bajo el foco; entonces el foco
   * pasa a la primera fila.
   */
  async cargar(): Promise<void> {
    const reintento = this.errorCarga();
    this.cargando.set(true);
    try {
      const r = await this.svc.pagina(null);
      await this.sumarAnuncios(r.filas);
      this.filas.set(r.filas);
      this.total.set(r.total ?? r.filas.length);
      this.errorCarga.set(false);
      if (reintento && r.filas.length) this.enfocarFila(r.filas[0].id);
    } catch {
      this.errorCarga.set(true);
    } finally {
      this.cargando.set(false);
    }
  }

  /** Siguiente página, detrás de las cargadas; el foco pasa a la primera fila nueva. */
  async mas(): Promise<void> {
    const ultima = this.filas().at(-1);
    if (this.cargandoMas() || !ultima) return;
    this.cargandoMas.set(true);
    try {
      const r = await this.svc.pagina(ultima.id);
      await this.sumarAnuncios(r.filas);
      this.filas.update((filas) => [...filas, ...r.filas]);
      // Menos de una página: no queda nada más, aunque el total contado al principio dijera otra cosa.
      if (r.filas.length < PAGINA_REGISTRO) this.total.set(this.filas().length);
      if (r.filas.length) this.enfocarFila(r.filas[0].id);
    } catch {
      this.snack.open(this.i18n.translate('admin.log.moreError'), this.i18n.translate('common.close'), {
        panelClass: 'snack--error',
        politeness: 'assertive',
        duration: 8000,
      });
    } finally {
      this.cargandoMas.set(false);
    }
  }

  /** Carga los anuncios citados que aún no se conocen (para su expediente y dirección). */
  private async sumarAnuncios(filas: AuditoriaAdmin[]): Promise<void> {
    const conocidos = this.anuncios();
    const ids = [...new Set(filas.filter((f) => f.accion === 'editar_propiedad').map((f) => f.objetivo))].filter(
      (id) => !conocidos.has(id),
    );
    if (!ids.length) return;
    const nuevos = await this.svc.anuncios(ids);
    this.anuncios.update((m) => new Map([...m, ...nuevos.map((a) => [a.id, a] as const)]));
  }

  private enfocarFila(id: number): void {
    afterNextRender(
      () => (this.host.nativeElement as HTMLElement).querySelector<HTMLElement>(`time[data-id="${id}"]`)?.focus(),
      { injector: this.injector },
    );
  }
}

function nombreDe(p: Profile): string {
  return [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || p.email || p.id.slice(0, 8);
}
