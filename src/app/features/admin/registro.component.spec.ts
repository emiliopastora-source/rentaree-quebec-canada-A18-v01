import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { AuditoriaAdmin, Profile } from '../../core/models/database.types';
import { RegistroAdminComponent } from './registro.component';
import { PAGINA_REGISTRO, RegistroService } from './registro.service';

const perfil = (id: string, first_name: string, last_name: string) =>
  ({ id, first_name, last_name, email: `${id}@example.com` }) as Profile;

const PERFILES = [perfil('a1', 'Ana', 'Admin'), perfil('u1', 'Uli', 'User')];

const fila = (id: number, f: Partial<AuditoriaAdmin>): AuditoriaAdmin => ({
  id,
  creado: '2026-12-23T04:00:00Z',
  actor: 'a1',
  accion: 'actualizar_usuario',
  objetivo: 'u1',
  detalle: {},
  ...f,
});

/** n filas de relleno, con ids decrecientes a partir de desde. */
const relleno = (desde: number, n: number) => Array.from({ length: n }, (_, i) => fila(desde - i, {}));

describe('RegistroAdminComponent', () => {
  let fixture: ComponentFixture<RegistroAdminComponent>;
  let svc: jasmine.SpyObj<RegistroService>;

  async function montar(): Promise<void> {
    TestBed.configureTestingModule({
      imports: [
        RegistroAdminComponent,
        TranslocoTestingModule.forRoot({
          langs: { fr: {} },
          translocoConfig: { availableLangs: ['fr'], defaultLang: 'fr' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideRouter([]),
        { provide: RegistroService, useValue: svc },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']) },
      ],
    });
    fixture = TestBed.createComponent(RegistroAdminComponent);
    fixture.componentRef.setInput('perfiles', PERFILES);
    fixture.componentRef.setInput('yo', 'a1');
    await estable();
  }

  async function estable(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** Sin traducciones, cada texto es su clave. */
  const estado = () => (fixture.nativeElement.querySelector('[role=status]') as HTMLElement).textContent!.trim();
  const boton = () => fixture.nativeElement.querySelector('.pie button') as HTMLButtonElement | null;
  const enfocada = () => document.activeElement?.getAttribute('data-id');

  beforeEach(() => {
    svc = jasmine.createSpyObj<RegistroService>('RegistroService', ['pagina', 'anuncios']);
    svc.anuncios.and.resolveTo([{ id: 'p1', expediente: 'EXP-202612-22-0001', unit_number: null, street: '1 rue Test', city: 'Montréal' }]);
  });

  it('da nombre a cada parte y traduce los cambios', async () => {
    svc.pagina.and.resolveTo({
      total: 4,
      filas: [
        fila(4, { detalle: { campos: { role: { de: 'cliente', a: 'escaner' }, phone: true } } }),
        fila(3, { accion: 'editar_propiedad', objetivo: 'p1', detalle: { campos: { scanned_by: { de: null, a: 'u1' } } } }),
        fila(2, { accion: 'desactivar_usuario', actor: 'u1', detalle: { ban: false } }),
        fila(1, { accion: 'crear_usuario', objetivo: '0123456789abcdef', detalle: { role: 'cliente' } }),
      ],
    });
    await montar();

    expect(svc.pagina).toHaveBeenCalledOnceWith(null);
    // Solo los anuncios citados, una vez.
    expect(svc.anuncios).toHaveBeenCalledOnceWith(['p1']);

    const [rol, tecnico, baja, alta] = fixture.componentInstance.vista();
    expect(rol.actor).toBe('Ana Admin');
    expect(rol.esYo).toBeTrue();
    expect(rol.objetivo).toEqual({ texto: 'Uli User' });
    expect(rol.cambios).toEqual([
      { campo: { key: 'admin.log.fields.role' }, de: { key: 'roles.cliente' }, a: { key: 'roles.escaner' } },
      { campo: { key: 'admin.log.fields.phone' } },
    ]);

    expect(tecnico.accionKey).toBe('admin.log.actions.editar_propiedad');
    expect(tecnico.objetivo).toEqual({ texto: '1 rue Test, Montréal', exp: 'EXP-202612-22-0001', enlace: '/propiedad/p1' });
    expect(tecnico.cambios).toEqual([{ campo: { key: 'admin.log.fields.scanned_by' }, de: { texto: '—' }, a: { texto: 'Uli User' } }]);

    expect(baja.esYo).toBeFalse();
    expect(baja.avisos).toEqual(['admin.log.warn.ban']);

    // Un id sin perfil cargado se muestra abreviado; el alta lleva el rol inicial.
    expect(alta.objetivo).toEqual({ texto: '01234567' });
    expect(alta.cambios).toEqual([{ campo: { key: 'admin.log.fields.role' }, a: { key: 'roles.cliente' } }]);

    expect(fixture.nativeElement.querySelector('a.addr')?.getAttribute('href')).toBe('/propiedad/p1');
    expect(estado()).toBe('admin.log.shown');
    expect(boton()).toBeNull();
  });

  it('«Voir plus» pide las anteriores a la última y lleva el foco a la primera nueva', async () => {
    svc.pagina.and.returnValues(
      Promise.resolve({ total: PAGINA_REGISTRO + 1, filas: relleno(100, PAGINA_REGISTRO) }),
      Promise.resolve({ total: null, filas: [fila(7, {})] }),
    );
    await montar();
    expect(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row').length).toBe(PAGINA_REGISTRO);
    expect(boton()?.textContent!.trim()).toBe('admin.log.more');

    boton()!.click();
    await estable();

    expect(svc.pagina).toHaveBeenCalledWith(100 - PAGINA_REGISTRO + 1);
    expect(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row').length).toBe(PAGINA_REGISTRO + 1);
    expect(enfocada()).toBe('7');
    expect(boton()).toBeNull();
  });

  it('una carga fallida lo dice y ofrece reintentar, no «aucune action»', async () => {
    svc.pagina.and.returnValues(
      Promise.reject({ message: 'Failed to fetch' }),
      Promise.resolve({ total: 1, filas: [fila(9, {})] }),
    );
    await montar();
    expect(estado()).toBe('common.checkConnection');
    expect(boton()?.textContent!.trim()).toBe('common.retry');

    boton()!.click();
    await estable();

    expect(estado()).toBe('admin.log.shown');
    expect(boton()).toBeNull();
    expect(enfocada()).toBe('9');
  });

  it('sin acciones lo dice en la línea de estado', async () => {
    svc.pagina.and.resolveTo({ total: 0, filas: [] });
    await montar();
    expect(estado()).toBe('admin.log.empty');
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
  });
});
