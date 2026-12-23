import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/auth/auth.service';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { EMPTY_FILTERS, PropertyFilters } from './property-filters';
import { PropertyService } from './property.service';

/** Cliente falso: anota cada RPC y devuelve lo que se le prepare. */
class SupabaseFalso {
  readonly llamadas: { fn: string; args: Record<string, unknown> }[] = [];
  respuesta: { data: unknown; error: unknown } = { data: { total: 0, propiedades: [] }, error: null };

  rpc(fn: string, args: Record<string, unknown>) {
    this.llamadas.push({ fn, args });
    return Promise.resolve(this.respuesta);
  }
}

describe('PropertyService.buscar', () => {
  let sb: SupabaseFalso;
  let svc: PropertyService;

  beforeEach(() => {
    sb = new SupabaseFalso();
    TestBed.configureTestingModule({
      providers: [
        { provide: SupabaseService, useValue: { client: sb } },
        { provide: AuthService, useValue: { isAuthenticated: () => false } },
      ],
    });
    svc = TestBed.inject(PropertyService);
  });

  it('pasa los filtros y la página a buscar_propiedades', async () => {
    const filtros: PropertyFilters = {
      text: '  Plateau ',
      types: ['apartamento', 'casa'],
      priceMin: 1000,
      priceMax: 2000,
      onlyMine: true,
      onlyScanned: true,
    };
    await svc.buscar(filtros, { orden: 'precio-asc', desde: 24, cantidad: 24 });

    expect(sb.llamadas).toEqual([
      {
        fn: 'buscar_propiedades',
        args: {
          p_texto: 'Plateau',
          p_tipos: ['apartamento', 'casa'],
          p_precio_min: 1000,
          p_precio_max: 2000,
          p_solo_mias: true,
          p_solo_escaneadas: true,
          p_orden: 'precio-asc',
          p_lat: null,
          p_lng: null,
          p_excluir: null,
          p_desde: 24,
          p_cantidad: 24,
          p_medios: true,
        },
      },
    ]);
  });

  it('sin opciones: recientes, desde el principio, todas y con medios; sin texto ni tipos manda null', async () => {
    await svc.buscar(EMPTY_FILTERS);
    const a = sb.llamadas[0].args;
    expect([a['p_texto'], a['p_tipos'], a['p_orden'], a['p_desde'], a['p_cantidad'], a['p_medios']]).toEqual([
      null, null, 'recientes', 0, null, true,
    ]);
  });

  it('pines: sin medios', async () => {
    await svc.buscar(EMPTY_FILTERS, { medios: false });
    expect(sb.llamadas[0].args['p_medios']).toBeFalse();
  });

  it('devuelve el total y la página', async () => {
    sb.respuesta = { data: { total: 57, propiedades: [{ id: 'a' }, { id: 'b' }] }, error: null };
    const r = await svc.buscar(EMPTY_FILTERS, { cantidad: 2 });
    expect(r.total).toBe(57);
    expect(r.propiedades.map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('propaga el error de la base', async () => {
    sb.respuesta = { data: null, error: { code: '22023', message: 'Orden desconocido' } };
    await expectAsync(svc.buscar(EMPTY_FILTERS)).toBeRejectedWith(jasmine.objectContaining({ code: '22023' }));
  });

  describe('nearby', () => {
    it('ordena por cercanía a la propiedad, sin ella, y con tope', async () => {
      await svc.nearby({ id: 'p1', latitude: 45.5, longitude: -73.6 }, 60);
      const a = sb.llamadas[0].args;
      expect([a['p_orden'], a['p_lat'], a['p_lng'], a['p_excluir'], a['p_cantidad']]).toEqual([
        'cerca', 45.5, -73.6, 'p1', 60,
      ]);
      // Las cercanas son siempre las disponibles, nunca "las mías".
      expect(a['p_solo_mias']).toBeFalse();
    });

    it('sin coordenadas pide cerca sin punto (la base da las más recientes)', async () => {
      await svc.nearby({ id: 'p1', latitude: null, longitude: null });
      const a = sb.llamadas[0].args;
      expect([a['p_orden'], a['p_lat'], a['p_lng']]).toEqual(['cerca', null, null]);
    });
  });
});
