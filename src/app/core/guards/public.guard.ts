import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

/**
 * Rutas públicas (carte vivante, listado, ficha): se ven sin sesión, pero
 * esperan a que la sesión se resuelva. Así no se pinta la vista de visitante
 * para cambiarla un instante después, y PropertyService ya sabe qué columnas
 * pedir (el contacto solo con sesión).
 *
 * Además, en la navegación inicial:
 * - una cuenta desactivada (vuelve de Google baneada, o su perfil inactivo la
 *   acaba de expulsar) va a /auth, donde se le explica el motivo;
 * - quien vuelve de Google sigue a la página desde la que pidió entrar, salvo
 *   que le falte el teléfono: entonces pasa antes por /completar-perfil, que
 *   puede posponer.
 */
export const publicGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  await auth.whenReady();

  if (!router.navigated && auth.cuentaDesactivada()) {
    return router.createUrlTree(['/auth']);
  }
  if (auth.isAuthenticated()) {
    const volver = auth.tomarVolver();
    if (volver && auth.needsProfileCompletion()) {
      return router.createUrlTree(['/completar-perfil'], { queryParams: { volver } });
    }
    if (volver) return router.parseUrl(volver);
  }
  return true;
};
