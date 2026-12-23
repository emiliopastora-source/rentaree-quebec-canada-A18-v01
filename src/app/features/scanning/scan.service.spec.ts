import { TestBed } from '@angular/core/testing';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { DimensionInput, ScanService } from './scan.service';

/**
 * Cliente de Supabase falso: anota cada RPC y devuelve el error que se le pida
 * para una función. Los guardados del escáner y la asignación son RPC de una
 * sola transacción, así que tocar una tabla directamente es un fallo del test.
 */
class SupabaseFalso {
  readonly llamadas: { fn: string; args: Record<string, unknown> }[] = [];
  readonly errores: Record<string, unknown> = {};

  rpc(fn: string, args: Record<string, unknown>) {
    this.llamadas.push({ fn, args });
    return Promise.resolve({ data: null, error: this.errores[fn] ?? null });
  }

  from(tabla: string): never {
    throw new Error(`escritura directa en ${tabla}: debería ser una RPC`);
  }
}

const pieza = (room_name: string, area: number | null): DimensionInput => ({
  room_name,
  width: null,
  length: null,
  area,
  unit: 'm',
});

describe('ScanService', () => {
  let sb: SupabaseFalso;
  let svc: ScanService;

  beforeEach(() => {
    sb = new SupabaseFalso();
    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: { client: sb } }],
    });
    svc = TestBed.inject(ScanService);
  });

  describe('saveDimensions', () => {
    it('manda la lista completa a guardar_medidas, sin la superficie total', async () => {
      const piezas = [pieza('Salon', 20.15), pieza('Chambre', 11.1), pieza('  ', 99)];
      await svc.saveDimensions('p1', piezas);

      expect(sb.llamadas).toEqual([{ fn: 'guardar_medidas', args: { p_propiedad: 'p1', p_piezas: piezas } }]);
      // La superficie la recalcula la base (trigger de property_dimensions).
      expect(Object.keys(sb.llamadas[0].args)).not.toContain('area');
    });

    it('propaga el error de la base', async () => {
      sb.errores['guardar_medidas'] = { code: '42501', message: 'denied' };
      await expectAsync(svc.saveDimensions('p1', [pieza('Salon', 20)])).toBeRejectedWith(
        jasmine.objectContaining({ code: '42501' }),
      );
    });
  });

  describe('saveTours', () => {
    it('manda la lista completa a guardar_recorridos, limpia y en orden', async () => {
      await svc.saveTours('p1', ['https://my.matterport.com/show/?m=a', ' https://kuula.co/share/b ', '']);

      expect(sb.llamadas).toEqual([
        {
          fn: 'guardar_recorridos',
          args: { p_propiedad: 'p1', p_urls: ['https://my.matterport.com/show/?m=a', 'https://kuula.co/share/b'] },
        },
      ]);
    });

    it('una lista vacía también se manda: deja la propiedad sin recorridos', async () => {
      await svc.saveTours('p1', []);
      expect(sb.llamadas).toEqual([{ fn: 'guardar_recorridos', args: { p_propiedad: 'p1', p_urls: [] } }]);
    });

    it('una URL no permitida no llega a la base', async () => {
      await expectAsync(
        svc.saveTours('p1', ['https://my.matterport.com/show/?m=a', 'javascript://matterport.com/%0aalert(1)']),
      ).toBeRejected();
      expect(sb.llamadas).toEqual([]);
    });

    it('propaga el error de la base', async () => {
      sb.errores['guardar_recorridos'] = { code: '23514', message: 'check' };
      await expectAsync(svc.saveTours('p1', ['https://kuula.co/share/b'])).toBeRejectedWith(
        jasmine.objectContaining({ code: '23514' }),
      );
    });
  });

  describe('assignScanner', () => {
    it('asigna con asignar_escaner, que mueve la visita y la propiedad juntas', async () => {
      await svc.assignScanner('s1', 'u1');
      expect(sb.llamadas).toEqual([{ fn: 'asignar_escaner', args: { p_solicitud: 's1', p_escaner: 'u1' } }]);
    });

    it('null quita el escáner', async () => {
      await svc.assignScanner('s1', null);
      expect(sb.llamadas).toEqual([{ fn: 'asignar_escaner', args: { p_solicitud: 's1', p_escaner: null } }]);
    });

    it('propaga el error de la base', async () => {
      sb.errores['asignar_escaner'] = { code: '22023', message: 'no es un escáner activo' };
      await expectAsync(svc.assignScanner('s1', 'u2')).toBeRejectedWith(jasmine.objectContaining({ code: '22023' }));
    });
  });
});
