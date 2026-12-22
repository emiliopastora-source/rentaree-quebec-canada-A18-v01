import { buildAddress, formatCAD, formatNumber, setActiveLocale } from './format';

/** Los espacios finos y duros de Intl, como espacios normales, para comparar. */
const espacios = (s: string) => s.replace(/[  ]/g, ' ');

describe('format', () => {
  afterEach(() => setActiveLocale('fr-CA'));

  it('formatCAD: dólares canadienses sin decimales, al estilo de cada idioma', () => {
    setActiveLocale('fr-CA');
    expect(espacios(formatCAD(1650))).toBe('1 650 $');
    setActiveLocale('en-CA');
    expect(formatCAD(1650)).toBe('$1,650');
  });

  it('formatCAD: sin precio, una raya', () => {
    expect(formatCAD(null)).toBe('—');
    expect(formatCAD(undefined)).toBe('—');
  });

  it('formatNumber: dos decimales con la coma o el punto del idioma', () => {
    setActiveLocale('fr-CA');
    expect(formatNumber(84.6)).toBe('84,60');
    setActiveLocale('en-CA');
    expect(formatNumber(84.6)).toBe('84.60');
    expect(formatNumber(Number.NaN)).toBe('—');
  });

  it('buildAddress: unidad, calle y ciudad', () => {
    expect(buildAddress({ street: '123 rue Saint-Denis', city: 'Montréal' })).toBe('123 rue Saint-Denis, Montréal');
    expect(buildAddress({ unit_number: '5', street: '123 rue Saint-Denis', city: 'Montréal' })).toBe(
      '5-123 rue Saint-Denis, Montréal',
    );
  });
});
