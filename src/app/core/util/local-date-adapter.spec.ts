import { TestBed } from '@angular/core/testing';
import { MAT_DATE_LOCALE } from '@angular/material/core';
import { LocalDateAdapter } from './local-date-adapter';

/** Las fechas se escriben AAAA-MM-JJ y se leen como fecha LOCAL, no UTC. */
describe('LocalDateAdapter', () => {
  let adapter: LocalDateAdapter;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [LocalDateAdapter, { provide: MAT_DATE_LOCALE, useValue: 'es-CA' }],
    });
    adapter = TestBed.inject(LocalDateAdapter);
  });

  it('lee AAAA-MM-JJ como ese mismo día en la zona local', () => {
    const d = adapter.parse('2026-11-30', null);
    expect(d).not.toBeNull();
    expect([d!.getFullYear(), d!.getMonth(), d!.getDate()]).toEqual([2026, 10, 30]);
    expect([d!.getHours(), d!.getMinutes()]).toEqual([0, 0]);
  });

  it('rechaza un día que no existe en vez de pasarlo al mes siguiente', () => {
    const d = adapter.parse('2026-02-31', null);
    expect(d).not.toBeNull();
    expect(adapter.isValid(d!)).toBeFalse();
  });

  it('escribe la fecha del campo como AAAA-MM-JJ en cualquier idioma', () => {
    const f = adapter.format(new Date(2026, 0, 5), { year: 'numeric', month: 'numeric', day: 'numeric' });
    expect(f).toBe('2026-01-05');
  });
});
