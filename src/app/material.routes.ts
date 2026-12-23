import { EnvironmentInjector, effect, inject, provideEnvironmentInitializer } from '@angular/core';
import { Routes } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';
import { DateAdapter, provideNativeDateAdapter } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { MAT_SNACK_BAR_DEFAULT_OPTIONS, MatSnackBar } from '@angular/material/snack-bar';
import { authGuard } from './core/guards/auth.guard';
import { cambiosSinGuardarGuard } from './core/guards/cambios-sin-guardar.guard';
import { perfilCompletoGuard } from './core/guards/perfil-completo.guard';
import { publicGuard } from './core/guards/public.guard';
import { roleGuard } from './core/guards/role.guard';
import { LanguageService, LOCALES } from './core/i18n/language.service';
import { LocalDateAdapter } from './core/util/local-date-adapter';

/**
 * Login y aplicación: todo lo que usa Angular Material.
 *
 * Vive en un archivo de rutas diferido A PROPÓSITO. Basta con importar un token
 * de Material (DateAdapter, MAT_FORM_FIELD_DEFAULT_OPTIONS…) desde app.config o
 * app.routes para que el FESM entero de material/core + CDK (~95 kB) entre en el
 * paquete inicial, y la landing no usa Material. Aquí solo se descarga al entrar
 * en /auth o en la app.
 */
export const MATERIAL_ROUTES: Routes = [
  {
    path: '',
    providers: [
      provideNativeDateAdapter(),
      // Mismo adaptador, pero AAAA-MM-JJ tecleado se lee en hora local.
      { provide: DateAdapter, useClass: LocalDateAdapter },
      { provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { appearance: 'outline', subscriptSizing: 'dynamic' } },
      // MatSnackBar es providedIn: 'root' y lee sus opciones del inyector raíz:
      // se vuelve a proveer aquí para que use las de este nivel.
      MatSnackBar,
      // Lo mismo con los diálogos, y aquí con más motivo: un diálogo creado
      // desde la raíz no ve el DateAdapter ni la apariencia de los campos de
      // este nivel. MatDialog delega en el Dialog del CDK, así que van los dos.
      Dialog,
      MatDialog,
      { provide: MAT_SNACK_BAR_DEFAULT_OPTIONS, useValue: { duration: 4000, horizontalPosition: 'center', verticalPosition: 'bottom' } },
      // Calendarios (datepicker) en el idioma activo, y que lo sigan al cambiarlo.
      provideEnvironmentInitializer(() => {
        const adapter = inject(DateAdapter);
        const lang = inject(LanguageService).lang;
        effect(() => adapter.setLocale(LOCALES[lang()]), { injector: inject(EnvironmentInjector) });
      }),
    ],
    // title: clave de traducción (la traduce TituloTraducidoStrategy).
    children: [
      {
        path: 'auth',
        title: 'auth.tabs.login',
        loadComponent: () =>
          import('./features/auth/auth.component').then((m) => m.AuthComponent),
      },
      {
        path: 'completar-perfil',
        title: 'profile.complete.title',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/auth/complete-profile.component').then(
            (m) => m.CompleteProfileComponent,
          ),
      },
      // Públicas: la carte vivante, el listado y la ficha se ven sin sesión (la
      // base las abre al rol anon, sin el contacto). Publicar, editar y alquilar
      // (ver el contacto) exigen sesión.
      {
        // Carte vivante: la pantalla de entrada tras el login.
        path: 'mapa',
        title: 'nav.liveMap',
        canActivate: [publicGuard],
        loadComponent: () =>
          import('./features/live-map/live-map-page.component').then((m) => m.LiveMapPageComponent),
      },
      {
        path: 'propiedades',
        title: 'property.list.heading',
        canActivate: [publicGuard],
        loadComponent: () =>
          import('./features/properties/listado/listado.component').then(
            (m) => m.ListadoComponent,
          ),
      },
      // El listado vivió en /quebec-city hasta 2026-12-23, aunque cubre todo
      // Quebec: los enlaces guardados siguen llevando a él, con su búsqueda (una
      // redirección relativa conserva la query). En producción ya redirige
      // Vercel (vercel.json); esto cubre ng serve.
      { path: 'quebec-city', redirectTo: 'propiedades', pathMatch: 'full' },
      { path: 'quebec-city/nueva', redirectTo: 'propiedades/nueva', pathMatch: 'full' },
      {
        path: 'propiedades/nueva',
        title: 'property.form.title',
        canActivate: [authGuard, perfilCompletoGuard],
        canDeactivate: [cambiosSinGuardarGuard],
        loadComponent: () =>
          import('./features/properties/property-form/property-form.component').then(
            (m) => m.PropertyFormComponent,
          ),
      },
      {
        path: 'propiedad/:id',
        title: 'titles.property',
        canActivate: [publicGuard],
        loadComponent: () =>
          import('./features/properties/property-detail/property-detail.component').then(
            (m) => m.PropertyDetailComponent,
          ),
      },
      {
        // Mismo formulario que el alta, en modo edición (precarga + update).
        path: 'propiedad/:id/editar',
        title: 'property.form.editTitle',
        canActivate: [authGuard, perfilCompletoGuard],
        canDeactivate: [cambiosSinGuardarGuard],
        loadComponent: () =>
          import('./features/properties/property-form/property-form.component').then(
            (m) => m.PropertyFormComponent,
          ),
      },
      {
        // Mi perfil: cada usuario edita sus datos, su foto y su contraseña.
        path: 'perfil',
        title: 'profile.title',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/profile/profile.component').then((m) => m.ProfileComponent),
      },
      {
        path: 'escaner',
        title: 'scanner.title',
        canActivate: [roleGuard(['escaner', 'administrador'])],
        loadComponent: () =>
          import('./features/scanning/scanner-dashboard.component').then(
            (m) => m.ScannerDashboardComponent,
          ),
      },
      {
        path: 'admin',
        title: 'admin.title',
        canActivate: [roleGuard(['administrador'])],
        loadComponent: () =>
          import('./features/admin/admin.component').then((m) => m.AdminComponent),
      },
      {
        // Cualquier otra dirección: página 404 (antes llevaba a la landing sin
        // decir nada). publicGuard, para que la barra no cambie al resolver la sesión.
        path: '**',
        title: 'notFound.title',
        canActivate: [publicGuard],
        loadComponent: () =>
          import('./features/no-encontrada/no-encontrada.component').then(
            (m) => m.NoEncontradaComponent,
          ),
      },
    ],
  },
];
