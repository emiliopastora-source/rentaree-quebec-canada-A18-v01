import { rutaVolver } from './auth.service';

/** ?volver= solo lleva a rutas internas: nunca fuera del sitio, nunca a /auth. */
describe('rutaVolver', () => {
  it('acepta rutas internas, con su query y su hash', () => {
    for (const ruta of ['/mapa', '/propiedad/abc', '/quebec-city?q=laval&tipo=condo', '/perfil#foto', '/authors']) {
      expect(rutaVolver(ruta)).withContext(ruta).toBe(ruta);
    }
  });

  it('rechaza las redirecciones abiertas', () => {
    for (const ruta of [
      '//evil.example',
      '//evil.example/mapa',
      '/\\evil.example',
      'https://evil.example',
      'javascript:alert(1)',
      'mapa',
    ]) {
      expect(rutaVolver(ruta)).withContext(ruta).toBeNull();
    }
  });

  it('rechaza volver a la propia pantalla de entrada', () => {
    for (const ruta of ['/auth', '/auth?volver=/mapa', '/auth/', '/auth#x']) {
      expect(rutaVolver(ruta)).withContext(ruta).toBeNull();
    }
  });

  it('devuelve null sin ruta', () => {
    expect(rutaVolver(null)).toBeNull();
    expect(rutaVolver(undefined)).toBeNull();
    expect(rutaVolver('')).toBeNull();
  });
});
