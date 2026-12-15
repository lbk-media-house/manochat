import { describe, it, expect, afterAll } from 'vitest';

const TZ_ORIGINAL = process.env.TZ;
process.env.TZ = 'UTC';
afterAll(() => { process.env.TZ = TZ_ORIGINAL; });

const { parseRange } = await import('@/lib/range');

const TARDE = new Date('2026-08-25T20:23:13.315Z'); // 17:23 em São Paulo
const MADRUGADA = new Date('2026-08-26T02:00:00.000Z'); // 23:00 do dia 25 em SP

describe('rótulos dos buckets do gráfico', () => {
  it('24h rotula a hora de São Paulo', () => {
    expect(parseRange('24h').bucketLabel(TARDE)).toBe('17h');
  });

  it('24h vira o dia junto com o fuso, não com o UTC', () => {
    expect(parseRange('24h').bucketLabel(MADRUGADA)).toBe('23h');
  });

  it('7d rotula o dia da semana sem o ponto da abreviação', () => {
    expect(parseRange('7d').bucketLabel(TARDE)).toBe('ter');
  });

  it('7d usa o dia da semana de São Paulo na virada', () => {
    expect(parseRange('7d').bucketLabel(MADRUGADA)).toBe('ter');
  });

  it('30d e 90d mantêm o formato dia/mês sem zero à esquerda', () => {
    expect(parseRange('30d').bucketLabel(TARDE)).toBe('25/8');
    expect(parseRange('90d').bucketLabel(TARDE)).toBe('25/8');
  });

  it('30d usa a data de São Paulo na virada', () => {
    expect(parseRange('30d').bucketLabel(MADRUGADA)).toBe('25/8');
  });
});
