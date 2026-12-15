import { describe, it, expect } from 'vitest';

process.env.DATABASE_URL ??= 'postgres://x:x@127.0.0.1:1/x';
const { extractIp } = await import('@/lib/auth-attempts');

describe('extractIp', () => {
  it('prefere cf-connecting-ip: atrás do Cloudflare o 1º valor do X-Forwarded-For é do cliente', () => {
    expect(extractIp({ 'x-forwarded-for': 'spoofed, 203.0.113.9', 'cf-connecting-ip': '198.51.100.4' })).toBe('198.51.100.4');
  });
  it('cai no primeiro X-Forwarded-For sem Cloudflare', () => {
    expect(extractIp({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1' })).toBe('203.0.113.9');
  });
  it('null sem headers de origem', () => {
    expect(extractIp({})).toBeNull();
    expect(extractIp(undefined)).toBeNull();
  });
});
