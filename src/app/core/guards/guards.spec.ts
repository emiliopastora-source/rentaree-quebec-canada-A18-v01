import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { AuthService } from '../auth/auth.service';
import { UserRole } from '../models/database.types';
import { authGuard } from './auth.guard';
import { cambiosSinGuardarGuard } from './cambios-sin-guardar.guard';
import { perfilCompletoGuard } from './perfil-completo.guard';
import { roleGuard } from './role.guard';

/** AuthService falso: solo lo que leen los guards. */
function authFalso(estado: { sesion: boolean; rol?: UserRole | null; sinTelefono?: boolean }) {
  return {
    whenReady: () => Promise.resolve(),
    isAuthenticated: signal(estado.sesion),
    role: signal(estado.rol ?? null),
    needsProfileCompletion: signal(estado.sinTelefono ?? false),
  };
}

const ruta = {} as ActivatedRouteSnapshot;
const estadoEn = (url: string) => ({ url }) as RouterStateSnapshot;

describe('guards', () => {
  function preparar(auth: ReturnType<typeof authFalso>): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: TranslocoService, useValue: { translate: (k: string) => k } },
      ],
    });
  }

  /** La URL a la que redirige el guard, o true si deja pasar. */
  async function resultado(guard: () => unknown): Promise<string | true> {
    const r = await TestBed.runInInjectionContext(guard);
    if (r === true) return true;
    expect(r).toBeInstanceOf(UrlTree);
    return TestBed.inject(Router).serializeUrl(r as UrlTree);
  }

  describe('authGuard', () => {
    it('deja pasar con sesión', async () => {
      preparar(authFalso({ sesion: true }));
      expect(await resultado(() => authGuard(ruta, estadoEn('/perfil')))).toBe(true);
    });

    it('sin sesión lleva a /auth con la ruta pedida en ?volver=', async () => {
      preparar(authFalso({ sesion: false }));
      expect(await resultado(() => authGuard(ruta, estadoEn('/propiedades/nueva')))).toBe(
        '/auth?volver=%2Fpropiedades%2Fnueva',
      );
    });
  });

  describe('roleGuard', () => {
    const soloEscaner = roleGuard(['escaner', 'administrador']);

    it('deja pasar un rol permitido', async () => {
      preparar(authFalso({ sesion: true, rol: 'escaner' }));
      expect(await resultado(() => soloEscaner(ruta, estadoEn('/escaner')))).toBe(true);
    });

    it('con otro rol lleva a /mapa', async () => {
      preparar(authFalso({ sesion: true, rol: 'cliente' }));
      expect(await resultado(() => soloEscaner(ruta, estadoEn('/escaner')))).toBe('/mapa');
    });

    it('sin sesión lleva a /auth con ?volver=', async () => {
      preparar(authFalso({ sesion: false }));
      expect(await resultado(() => soloEscaner(ruta, estadoEn('/escaner')))).toBe('/auth?volver=%2Fescaner');
    });
  });

  describe('perfilCompletoGuard', () => {
    it('deja pasar con teléfono', async () => {
      preparar(authFalso({ sesion: true }));
      expect(await resultado(() => perfilCompletoGuard(ruta, estadoEn('/propiedades/nueva')))).toBe(true);
    });

    it('sin teléfono lleva a completar el perfil, explicando que es para publicar', async () => {
      preparar(authFalso({ sesion: true, sinTelefono: true }));
      expect(await resultado(() => perfilCompletoGuard(ruta, estadoEn('/propiedad/abc/editar')))).toBe(
        '/completar-perfil?volver=%2Fpropiedad%2Fabc%2Feditar&motivo=publicar',
      );
    });
  });

  describe('cambiosSinGuardarGuard', () => {
    const pantalla = (cambios: boolean) => ({ hayCambiosSinGuardar: () => cambios });
    const salir = (cambios: boolean) =>
      TestBed.runInInjectionContext(() =>
        cambiosSinGuardarGuard(pantalla(cambios), ruta, estadoEn('/x'), estadoEn('/y')),
      );

    beforeEach(() => preparar(authFalso({ sesion: true })));

    it('sin cambios sale sin preguntar', () => {
      const confirmar = spyOn(window, 'confirm');
      expect(salir(false)).toBe(true);
      expect(confirmar).not.toHaveBeenCalled();
    });

    it('con cambios pregunta, y se queda si se cancela', () => {
      const confirmar = spyOn(window, 'confirm').and.returnValue(false);
      expect(salir(true)).toBe(false);
      expect(confirmar).toHaveBeenCalledOnceWith('common.unsavedChanges');
    });

    it('con cambios sale si se acepta', () => {
      spyOn(window, 'confirm').and.returnValue(true);
      expect(salir(true)).toBe(true);
    });
  });
});
