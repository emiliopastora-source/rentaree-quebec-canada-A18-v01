import { PropertyDimension } from '../../../core/models/database.types';
import { layoutRooms } from './floor-model.component';

const pieza = (room_name: string, width: number | null, length: number | null, area: number | null = null, unit = 'm'): PropertyDimension => ({
  id: room_name,
  property_id: 'p1',
  room_name,
  width,
  length,
  area,
  height: null,
  unit,
});

/** La maqueta coloca cada pieza con sus medidas exactas; solo la posición es aproximada. */
describe('layoutRooms', () => {
  it('conserva las medidas de cada pieza, con el lado largo en horizontal', () => {
    const { boxes } = layoutRooms([pieza('Salon', 4, 5), pieza('Chambre', 3, 3.5)]);
    const salon = boxes.find((b) => b.name === 'Salon')!;
    expect([salon.w, salon.l]).toEqual([5, 4]);
  });

  it('ninguna pieza se solapa con otra', () => {
    const { boxes } = layoutRooms([
      pieza('Salon', 4, 5.2),
      pieza('Cuisine', 3, 3.4),
      pieza('Chambre 1', 3.2, 3.6),
      pieza('Chambre 2', 2.8, 3),
      pieza('SdB', 2, 2.4),
      pieza('Entrée', 1.2, 2),
    ]);
    expect(boxes.length).toBe(6);
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b) continue;
        const separadas = a.x + a.w <= b.x + 1e-9 || b.x + b.w <= a.x + 1e-9 || a.z + a.l <= b.z + 1e-9 || b.z + b.l <= a.z + 1e-9;
        expect(separadas).withContext(`${a.name} / ${b.name}`).toBeTrue();
      }
    }
  });

  it('deduce el lado que falta del área, convierte pies a metros e ignora lo que no se puede medir', () => {
    const { boxes } = layoutRooms([pieza('Bureau', 3, null, 9), pieza('Cave', 10, 10, null, 'ft'), pieza('Placard', null, null)]);
    expect(boxes.map((b) => b.name).sort()).toEqual(['Bureau', 'Cave']);
    const cave = boxes.find((b) => b.name === 'Cave')!;
    expect(cave.w).toBeCloseTo(3.048, 3);
  });

  it('sin piezas medibles, una maqueta vacía', () => {
    expect(layoutRooms([])).toEqual({ boxes: [], width: 0, depth: 0 });
  });
});
