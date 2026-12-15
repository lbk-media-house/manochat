import { describe, it, expect } from 'vitest';
import { bearerMatches } from '@/lib/api/bearer';

const TOKEN = 'a'.repeat(64);

describe('bearerMatches', () => {
  it('aceita o token exato', () => {
    expect(bearerMatches(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
  });
  it('rejeita token diferente do mesmo tamanho', () => {
    expect(bearerMatches(`Bearer ${'b'.repeat(64)}`, TOKEN)).toBe(false);
  });
  it('rejeita token de tamanho diferente sem lançar', () => {
    expect(bearerMatches('Bearer abc', TOKEN)).toBe(false);
  });
  it('rejeita header ausente ou sem o prefixo Bearer', () => {
    expect(bearerMatches(null, TOKEN)).toBe(false);
    expect(bearerMatches(TOKEN, TOKEN)).toBe(false);
    expect(bearerMatches(`Basic ${TOKEN}`, TOKEN)).toBe(false);
  });
  it('nunca libera quando o token esperado está vazio', () => {
    expect(bearerMatches('Bearer ', '')).toBe(false);
    expect(bearerMatches('Bearer x', undefined)).toBe(false);
  });
});
