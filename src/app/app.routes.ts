import { Routes } from '@angular/router';

/**
 * La landing (CSS propio) va sola; todo lo que usa Angular Material — login y
 * aplicación — cuelga de material.routes.ts, que se carga en diferido junto con
 * sus providers. Ver el comentario de ese archivo antes de mover rutas aquí.
 */
export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'titles.landing',
    loadComponent: () =>
      import('./features/landing/landing.component').then((m) => m.LandingComponent),
  },
  {
    path: '',
    loadChildren: () => import('./material.routes').then((m) => m.MATERIAL_ROUTES),
  },

  { path: '**', redirectTo: '' },
];
