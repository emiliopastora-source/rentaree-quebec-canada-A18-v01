import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

/**
 * Publicar y editar exigen un perfil completo: el teléfono es el contacto de los
 * anuncios, y quien entra con Google no lo tiene. Sin él, lleva a
 * /completar-perfil, que después sigue a la ruta pedida.
 *
 * Va detrás de authGuard: sin sesión no decide nada (authGuard ya redirige).
 */
export const perfilCompletoGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  await auth.whenReady();

  return auth.needsProfileCompletion()
    ? router.createUrlTree(['/completar-perfil'], {
        queryParams: { volver: state.url, motivo: 'publicar' },
      })
    : true;
};
