import { TestBed } from '@angular/core/testing';
import { SupabaseService } from './supabase.service';

describe('SupabaseService (supabase-js en diferido)', () => {
  it('no da el cliente hasta que la librería ha cargado, y después siempre el mismo', async () => {
    const servicio = TestBed.inject(SupabaseService);

    // import() resuelve en una tarea posterior: justo tras crear el servicio aún no hay cliente.
    expect(() => servicio.client).toThrowError(/aún no ha cargado/);

    const cliente = await servicio.listo();
    expect(servicio.client).toBe(cliente);
    expect(await servicio.listo()).toBe(cliente);
  });
});
