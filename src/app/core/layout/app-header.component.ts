import { Component, ElementRef, computed, inject, signal, viewChild, ChangeDetectionStrategy } from '@angular/core';
import { IsActiveMatchOptions, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { AuthService } from '../auth/auth.service';
import { LanguageSwitcherComponent } from '../i18n/language-switcher.component';
import { AvatarComponent } from './avatar.component';
import { BrandComponent } from './brand.component';

/**
 * Barra superior, LA MISMA EN TODAS LAS PÁGINAS: landing, acceso, completar el
 * perfil y cada pantalla de la app. No hay "shell": cada pantalla la importa y
 * la coloca ella misma. Composición de la referencia (marca · modos subrayados ·
 * idioma · acción · usuario).
 *
 * Sin Angular Material, a propósito: la landing la usa y Material no debe
 * entrar en su carga. Los botones son la primitiva .btn y el menú de cuenta es
 * un desplegable propio (patrón disclosure: botón con aria-expanded que abre
 * una lista de enlaces), que se cierra con Escape, al hacer clic fuera o al
 * salir el foco.
 *
 * Sin sesión muestra los dos modos públicos y "Se connecter", que vuelve a la
 * página actual tras entrar (?volver=). La marca lleva entonces a la landing.
 *
 * Móvil primero: por debajo de 760px los modos bajan a una barra inferior fija,
 * al alcance del pulgar, con el inset del indicador de inicio de iOS.
 * Las opciones por rol (Escáner, Admin) se muestran según auth.role(); la
 * seguridad real la imponen los guards + RLS.
 */
@Component({
  selector: 'app-header',
  imports: [
    RouterLink, RouterLinkActive, TranslocoDirective,
    LanguageSwitcherComponent, BrandComponent, AvatarComponent,
  ],
  host: { '(document:click)': 'clicFuera($event)' },
  template: `
    <ng-container *transloco="let t">
      <a class="skip" href="#main">{{ t('nav.skip') }}</a>

      <header class="top">
        <app-brand [link]="auth.isAuthenticated() ? '/mapa' : '/'" [tagline]="true" />

        <nav class="modes" [attr.aria-label]="t('nav.main')">
          <a routerLink="/mapa" routerLinkActive="on" ariaCurrentWhenActive="page">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>
            {{ t('nav.liveMap') }}
          </a>
          <a routerLink="/propiedades" routerLinkActive="on" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="soloRuta">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/></svg>
            {{ t('nav.properties') }}
          </a>
          @if (isScanner()) {
            <a routerLink="/escaner" routerLinkActive="on" ariaCurrentWhenActive="page">
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="m12 7 4.5 2.5v5L12 17l-4.5-2.5v-5z"/></svg>
              {{ t('nav.scans') }}
            </a>
          }
          @if (isAdmin()) {
            <a routerLink="/admin" routerLinkActive="on" ariaCurrentWhenActive="page">
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8.2 7 10 4-1.8 7-5.5 7-10V6z"/><path d="m9 12 2 2 4-4"/></svg>
              {{ t('nav.admin') }}
            </a>
          }
        </nav>

        <span class="spacer"></span>

        <app-language-switcher class="langs" />

        @if (auth.isAuthenticated()) {
          <a routerLink="/propiedades/nueva" class="btn btn--pri new">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
            {{ t('nav.newProperty') }}
          </a>

          <!-- Menú de cuenta: desplegable propio (ver el comentario de la clase). -->
          <div #cuenta class="cuenta" (focusout)="alSalirFoco($event)" (keydown.escape)="cerrarMenu(true)">
            <button #disparador type="button" class="me" aria-controls="menu-cuenta"
              [attr.aria-expanded]="menuAbierto()" (click)="alternarMenu()">
              <!-- El nombre visible va primero en el nombre accesible (WCAG 2.5.3). -->
              <span class="me__txt">
                <b>{{ nombre() }}</b>
                @if (auth.role(); as r) { <small>{{ t('roles.' + r) }}</small> }
              </span>
              <span class="sr-only">{{ t('nav.account') }}</span>
              <app-avatar class="av" [perfil]="auth.profile()" [size]="36" />
            </button>

            <div id="menu-cuenta" class="menu" tabindex="-1" [hidden]="!menuAbierto()">
              <div class="menu-h">
                <b>{{ nombre() }}</b>
                <span>{{ auth.profile()?.email }}</span>
              </div>
              <a class="menu__i" routerLink="/perfil" routerLinkActive="on" ariaCurrentWhenActive="page"
                (click)="cerrarMenu()">{{ t('nav.profile') }}</a>
              <a class="menu__i" routerLink="/propiedades/nueva" routerLinkActive="on" ariaCurrentWhenActive="page"
                (click)="cerrarMenu()">{{ t('nav.newProperty') }}</a>
              <button type="button" class="menu__i" (click)="salir()">{{ t('nav.signOut') }}</button>
            </div>
          </div>
        } @else {
          <!-- Mientras se lee la sesión, el enlace guarda su sitio sin verse: así un
               usuario con sesión no ve aparecer «Se connecter» y cambiar a su cuenta. -->
          <a routerLink="/auth" [queryParams]="{ volver: volver() }" routerLinkActive="on" ariaCurrentWhenActive="page"
            class="btn btn--pri entrar" [class.espera]="auth.loading()">{{ t('nav.signIn') }}</a>
        }
      </header>

      <nav class="tabbar" [attr.aria-label]="t('nav.main')">
        <a routerLink="/mapa" routerLinkActive="on" ariaCurrentWhenActive="page">
          <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>
          <span>{{ t('nav.liveMap') }}</span>
        </a>
        <a routerLink="/propiedades" routerLinkActive="on" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="soloRuta">
          <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/></svg>
          <span>{{ t('nav.properties') }}</span>
        </a>
        @if (isScanner()) {
          <a routerLink="/escaner" routerLinkActive="on" ariaCurrentWhenActive="page">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="m12 7 4.5 2.5v5L12 17l-4.5-2.5v-5z"/></svg>
            <span>{{ t('nav.scans') }}</span>
          </a>
        }
        @if (isAdmin()) {
          <a routerLink="/admin" routerLinkActive="on" ariaCurrentWhenActive="page">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8.2 7 10 4-1.8 7-5.5 7-10V6z"/><path d="m9 12 2 2 4-4"/></svg>
            <span>{{ t('nav.admin') }}</span>
          </a>
        }
        @if (auth.isAuthenticated()) {
          <a routerLink="/propiedades/nueva" routerLinkActive="on" ariaCurrentWhenActive="page">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>
            <span>{{ t('nav.publish') }}</span>
          </a>
        } @else {
          <a routerLink="/auth" [queryParams]="{ volver: volver() }" routerLinkActive="on" ariaCurrentWhenActive="page"
            [class.espera]="auth.loading()">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
            <span>{{ t('nav.signIn') }}</span>
          </a>
        }
      </nav>
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    /* visibility también lo saca del orden de tabulación y de los lectores de pantalla. */
    .espera { visibility: hidden; }
    .top {
      position: sticky; top: 0; z-index: var(--z-top);
      display: flex; align-items: center; gap: 22px;
      min-height: calc(var(--top) + env(safe-area-inset-top, 0px));
      padding: env(safe-area-inset-top, 0px) max(var(--gutter), env(safe-area-inset-right, 0px)) 0 max(var(--gutter), env(safe-area-inset-left, 0px));
      background: color-mix(in srgb, var(--cream) 94%, transparent);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border-bottom: 1px solid var(--line);
    }
    .spacer { flex: 1; }

    /* Modos: subrayado espresso, como "Live map / Back office". */
    .modes { display: flex; align-self: stretch; gap: 24px; }
    .modes a {
      display: flex; align-items: center; gap: 8px; padding: 0 2px;
      font-weight: 600; font-size: 13px; color: var(--ink3); text-decoration: none;
      border-bottom: 1.5px solid transparent; margin-bottom: -1px;
      transition: color var(--dur-fast) ease, border-color var(--dur-fast) ease;
    }
    .modes a.on { color: var(--ink); border-bottom-color: var(--espresso); }
    .modes .i { width: 17px; height: 17px; }

    .new .i { width: 16px; height: 16px; }

    /* — Cuenta: botón + desplegable — */
    .cuenta { position: relative; }
    .me {
      display: flex; align-items: center; gap: 11px; min-height: var(--touch);
      padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; text-align: right;
    }
    .me__txt b { display: block; font-weight: 600; font-size: 13px; }
    .me__txt small { display: block; font-size: 11px; font-weight: 500; color: var(--ink3); }
    .av { transition: transform var(--dur-press) var(--ease-out); }
    .me:active .av { transform: scale(0.95); }

    .menu {
      position: absolute; top: calc(100% + 8px); right: 0; z-index: 1;
      display: flex; flex-direction: column;
      min-width: 240px; max-width: calc(100vw - 2 * var(--gutter)); padding-bottom: var(--s1);
      background: var(--card); border: 1px solid var(--line); border-radius: var(--r);
      box-shadow: var(--shadow-lg); outline: none;
      transform-origin: top right;
    }
    .menu[hidden] { display: none; }
    .menu-h { display: flex; flex-direction: column; gap: 2px; padding: 12px 16px 10px; margin-bottom: var(--s1); border-bottom: 1px solid var(--line); }
    .menu-h b { font-family: var(--serif); font-size: 19px; font-weight: 600; }
    .menu-h span { font-size: var(--fs-xs); color: var(--ink3); overflow-wrap: anywhere; }
    .menu__i {
      display: flex; align-items: center; min-height: 48px; padding: 0 var(--s4);
      border: 0; background: none; color: var(--ink); font: inherit; font-size: var(--fs-sm); font-weight: 500;
      text-align: left; text-decoration: none; cursor: pointer;
    }
    .menu__i.on { font-weight: 700; }
    /* Aparece desde el botón que lo abre (origen arriba a la derecha). */
    @media (prefers-reduced-motion: no-preference) {
      .menu:not([hidden]) { animation: menu-in var(--dur-fast) var(--ease-out); }
    }
    @keyframes menu-in { from { opacity: 0; transform: translateY(-4px) scale(0.97); } }

    @media (hover: hover) and (pointer: fine) {
      .modes a:not(.on):hover { color: var(--ink); }
      .menu__i:hover { background: var(--linen); }
    }

    /* Barra inferior (solo móvil). */
    .tabbar { display: none; }

    @media (max-width: 759px) {
      .top { gap: 10px; }
      .modes, .new, .me__txt, .entrar { display: none; }
      .tabbar {
        position: fixed; inset: auto 0 0 0; z-index: var(--z-top);
        display: grid; grid-auto-flow: column; grid-auto-columns: 1fr;
        padding: 6px max(8px, env(safe-area-inset-right, 0px)) calc(6px + env(safe-area-inset-bottom, 0px)) max(8px, env(safe-area-inset-left, 0px));
        background: color-mix(in srgb, var(--cream) 96%, transparent);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        border-top: 1px solid var(--line);
      }
      .tabbar a {
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
        min-height: 52px; border-radius: var(--r-sm);
        font-size: 11px; font-weight: 600; color: var(--ink3); text-decoration: none;
        transition: color var(--dur-fast) ease, transform var(--dur-press) var(--ease-out);
      }
      .tabbar a:active { transform: scale(0.96); }
      .tabbar a.on { color: var(--ink); }
      .tabbar a.on .i { color: var(--bronze); }
      .tabbar .i { width: 22px; height: 22px; }
    }
  `],
})
export class AppHeaderComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /**
   * El listado: activo solo en su ruta exacta (no en /propiedades/nueva, que
   * tiene su propio enlace), pero con cualquier búsqueda, porque el listado
   * escribe sus filtros y su vista en la query. Con exact: true la comparaba
   * también, y el enlace dejaba de marcarse al filtrar.
   */
  readonly soloRuta: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  };

  private readonly cuenta = viewChild<ElementRef<HTMLElement>>('cuenta');
  private readonly disparador = viewChild<ElementRef<HTMLButtonElement>>('disparador');

  readonly menuAbierto = signal(false);

  readonly isAdmin = computed(() => this.auth.role() === 'administrador');
  readonly isScanner = computed(() => this.auth.role() === 'escaner' || this.isAdmin());

  readonly nombre = computed(() => {
    const p = this.auth.profile();
    return p ? `${p.first_name} ${p.last_name}`.trim() : '';
  });

  /**
   * ?volver= de "Se connecter": la página actual, para seguir en ella tras
   * entrar. En /auth se conserva el que ya traía (no se anida /auth en /auth);
   * desde la landing, ninguno (tras entrar se va a /mapa).
   */
  volver(): string | null {
    const url = this.router.url;
    if (url === '/' || url.startsWith('/#') || url.startsWith('/?')) return null;
    if (url.startsWith('/auth')) return this.router.parseUrl(url).queryParams['volver'] ?? null;
    return url;
  }

  alternarMenu(): void {
    this.menuAbierto.update((v) => !v);
  }

  /** Con devolverFoco (Escape), el foco vuelve al botón que abrió el menú. */
  cerrarMenu(devolverFoco = false): void {
    if (!this.menuAbierto()) return;
    this.menuAbierto.set(false);
    if (devolverFoco) this.disparador()?.nativeElement.focus();
  }

  clicFuera(ev: MouseEvent): void {
    if (!this.menuAbierto()) return;
    const raiz = this.cuenta()?.nativeElement;
    if (raiz && !raiz.contains(ev.target as Node)) this.cerrarMenu();
  }

  /**
   * El foco sale del menú hacia otro elemento (Tab tras el último enlace): se
   * cierra. Sin destino (otra ventana, un clic en una zona no enfocable) no se
   * hace nada: de los clics ya se ocupa clicFuera().
   */
  alSalirFoco(ev: FocusEvent): void {
    const destino = ev.relatedTarget as Node | null;
    const raiz = this.cuenta()?.nativeElement;
    if (destino && raiz && !raiz.contains(destino)) this.cerrarMenu();
  }

  async salir(): Promise<void> {
    this.menuAbierto.set(false);
    await this.auth.signOut();
    void this.router.navigate(['/']);
  }
}
