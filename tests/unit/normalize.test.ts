import { describe, it, expect } from 'vitest';
import { normalize } from '@/lib/matching/normalize';

describe('normalize', () => {
  it('lowercases', () => expect(normalize('PREÇO')).toBe('preco'));
  it('strips accents', () => expect(normalize('preço')).toBe('preco'));
  it('strips punctuation', () => expect(normalize('preço!!')).toBe('preco'));
  it('collapses whitespace', () => expect(normalize('  o   preço  ')).toBe('o preco'));
  it('keeps numbers', () => expect(normalize('R$ 100,00')).toBe('r 100 00'));
  it('handles emoji', () => expect(normalize('preço 🤩')).toBe('preco'));
  it('empty string', () => expect(normalize('')).toBe(''));
});
