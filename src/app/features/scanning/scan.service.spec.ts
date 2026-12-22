import { TestBed } from '@angular/core/testing';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { DimensionInput, ScanService } from './scan.service';

/**
 * Cliente de Supabase falso: anota cada operación y devuelve el error que se le
 * pida para una tabla y operación ('property_dimensions.delete').
 */
class SupabaseFalso {
  readonly llamadas: { tabla: string; op: string; valor?: unknown }[] = [];
  readonly errores: Record<string, unknown> = {};

  from(tabla: string) {
    let op = 'select';
    const q = {
      delete: () => ((op = 'delete'), this.llamadas.push({ tabla, op }), q),
      insert: (valor: unknown) => ((op = 'insert'), this.llamadas.push({ tabla, op, valor }), q),
      update: (valor: unknown) => ((op = 'update'), this.llamadas.push({ tabla, op, valor }), q),
      eq: () => q,
      then: (ok: (r: { error: unknown }) => unknown, mal?: (e: unknown) => unknown) =>
        Promise.resolve({ error: this.errores[`${tabla}.${op}`] ?? null }).then(ok, mal),
    };
    return q;
  }

  ops(): string[] {
    return this.llamadas.map((l) => `${l.tabla}.${l.op}`);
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
    it('reemplaza las piezas y escribe la superficie total como su suma (en m²)', async () => {
      await svc.saveDimensions('p1', [pieza('Salon', 20.15), pieza('Chambre', 11.1), pieza('  ', 99)]);

      expect(sb.ops()).toEqual(['property_dimensions.delete', 'property_dimensions.insert', 'properties.update']);
      // Una fila sin nombre no se guarda ni cuenta en el total.
      expect((sb.llamadas[1].valor as unknown[]).length).toBe(2);
      expect(sb.llamadas[2].valor).toEqual({ area: 31.25, area_unit: 'm2' });
    });

    it('si el borrado falla, no inserta nada (no duplica piezas)', async () => {
      sb.errores['property_dimensions.delete'] = { message: 'denied' };
      await expectAsync(svc.saveDimensions('p1', [pieza('Salon', 20)])).toBeRejected();
      expect(sb.ops()).toEqual(['property_dimensions.delete']);
    });
  });

  describe('saveTours', () => {
    it('reemplaza los recorridos por la lista completa, en orden', async () => {
      await svc.saveTours('p1', ['https://my.matterport.com/show/?m=a', ' https://kuula.co/share/b ', '']);

      expect(sb.ops()).toEqual(['property_media.delete', 'property_media.insert']);
      const filas = sb.llamadas[1].valor as { embed_url: string; sort_order: number }[];
      expect(filas.map((f) => [f.embed_url, f.sort_order])).toEqual([
        ['https://my.matterport.com/show/?m=a', 0],
        ['https://kuula.co/share/b', 1],
      ]);
    });

    it('una URL no permitida no borra ni guarda nada', async () => {
      await expectAsync(
        svc.saveTours('p1', ['https://my.matterport.com/show/?m=a', 'javascript://matterport.com/%0aalert(1)']),
      ).toBeRejected();
      expect(sb.ops()).toEqual([]);
    });

    it('si el borrado falla, no inserta nada', async () => {
      sb.errores['property_media.delete'] = { message: 'denied' };
      await expectAsync(svc.saveTours('p1', ['https://kuula.co/share/b'])).toBeRejected();
      expect(sb.ops()).toEqual(['property_media.delete']);
    });
  });
});
