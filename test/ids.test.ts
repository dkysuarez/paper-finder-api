import { describe, expect, it } from 'vitest';
import { normalizeArxivId, normalizeDoi } from '../src/ids';

describe('normalizeDoi', () => {
  it('quita prefijos y pasa a minúsculas', () => {
    expect(normalizeDoi('https://doi.org/10.1038/NATURE12373')).toBe('10.1038/nature12373');
    expect(normalizeDoi('doi: 10.1000/ABC')).toBe('10.1000/abc');
    expect(normalizeDoi('http://dx.doi.org/10.1000/x')).toBe('10.1000/x');
  });

  it('limpia puntuación final y sufijos de visor', () => {
    expect(normalizeDoi('10.1002/anie.201915678.')).toBe('10.1002/anie.201915678');
    expect(normalizeDoi('10.1002/anie.201915678/full')).toBe('10.1002/anie.201915678');
    expect(normalizeDoi('10.1093/abc/xyz123/pdf')).toBe('10.1093/abc/xyz123');
    expect(normalizeDoi('(ver 10.1000/abc.1)')).toBeNull(); // no empieza por 10.
    expect(normalizeDoi('10.1000/abc.1)')).toBe('10.1000/abc.1');
    expect(normalizeDoi('10.1016/S0140-6736(20)30183-5')).toBe('10.1016/s0140-6736(20)30183-5');
    expect(normalizeDoi('10.1002/(sici)1097-0258(19990115)')).toBe('10.1002/(sici)1097-0258(19990115)');
  });

  it('decodifica DOIs codificados en la URL', () => {
    expect(normalizeDoi('10.1016%2FS0140-6736(20)30183-5')).toBe('10.1016/s0140-6736(20)30183-5');
  });

  it('rechaza lo que no es un DOI', () => {
    expect(normalizeDoi('hola')).toBeNull();
    expect(normalizeDoi('')).toBeNull();
    expect(normalizeDoi(null)).toBeNull();
  });
});

describe('normalizeArxivId', () => {
  it('acepta IDs nuevos y viejos, sin versión', () => {
    expect(normalizeArxivId('arXiv:2301.00001v3')).toBe('2301.00001');
    expect(normalizeArxivId('hep-th/9901001')).toBe('hep-th/9901001');
  });

  it('rechaza IDs inválidos', () => {
    expect(normalizeArxivId('2301')).toBeNull();
  });
});
