import { describe, it, expect } from 'vitest';
import { rateLimit } from '@/lib/api/rate-limit';

describe('rateLimit', () => {
  it('libera até o limite e bloqueia o excedente na mesma janela', () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) expect(rateLimit('ip-a', 3, 60_000, t0 + i)).toBe(true);
    expect(rateLimit('ip-a', 3, 60_000, t0 + 10)).toBe(false);
  });
  it('não mistura chaves', () => {
    const t0 = 2_000_000;
    for (let i = 0; i < 3; i++) rateLimit('ip-b', 3, 60_000, t0);
    expect(rateLimit('ip-c', 3, 60_000, t0)).toBe(true);
  });
  it('reabre depois da janela', () => {
    const t0 = 3_000_000;
    for (let i = 0; i < 3; i++) rateLimit('ip-d', 3, 60_000, t0);
    expect(rateLimit('ip-d', 3, 60_000, t0 + 59_999)).toBe(false);
    expect(rateLimit('ip-d', 3, 60_000, t0 + 60_000)).toBe(true);
  });
});
