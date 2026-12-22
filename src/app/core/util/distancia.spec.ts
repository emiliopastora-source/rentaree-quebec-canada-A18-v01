import { distanceKm } from './distancia';

describe('distanceKm', () => {
  // Centros aproximados de Montréal y de Laval.
  const montreal = { lat: 45.5019, lng: -73.5674 };
  const laval = { lat: 45.5697, lng: -73.692 };

  it('Montréal–Laval está a unos 12 km', () => {
    const d = distanceKm(montreal.lat, montreal.lng, laval.lat, laval.lng);
    expect(d).toBeGreaterThan(11);
    expect(d).toBeLessThan(13);
  });

  it('el mismo punto está a 0 km', () => {
    expect(distanceKm(montreal.lat, montreal.lng, montreal.lat, montreal.lng)).toBe(0);
  });

  it('sin coordenadas, la propiedad queda al final (Infinity)', () => {
    expect(distanceKm(montreal.lat, montreal.lng, null, -73.6)).toBe(Infinity);
    expect(distanceKm(montreal.lat, montreal.lng, 45.5, null)).toBe(Infinity);
  });
});
