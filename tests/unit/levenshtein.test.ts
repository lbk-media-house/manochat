import { describe, it, expect } from 'vitest';
import { levenshtein } from '@/lib/matching/levenshtein';

describe('levenshtein', () => {
  it('identical', () => expect(levenshtein('preco', 'preco')).toBe(0));
  it('one substitution', () => expect(levenshtein('preco', 'pteco')).toBe(1));
  it('one deletion', () => expect(levenshtein('preco', 'reco')).toBe(1));
  it('one insertion', () => expect(levenshtein('preco', 'precos')).toBe(1));
  it('two changes', () => expect(levenshtein('preco', 'pretto')).toBe(2));
  it('completely different', () => expect(levenshtein('abc', 'xyz')).toBe(3));
  it('empty vs non-empty', () => expect(levenshtein('', 'abc')).toBe(3));
  it('both empty', () => expect(levenshtein('', '')).toBe(0));
});
