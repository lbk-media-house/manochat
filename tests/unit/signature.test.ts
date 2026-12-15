import { describe, it, expect } from 'vitest';
import { verifySignature } from '@/lib/meta/signature';
import crypto from 'node:crypto';

const SECRET = 'app_secret_123';
const sign = (body: string) => 'sha256=' + crypto.createHmac('sha256', SECRET).update(body).digest('hex');

describe('verifySignature', () => {
  it('valid signature', () => {
    const body = '{"foo":"bar"}';
    expect(verifySignature(body, sign(body), SECRET)).toBe(true);
  });
  it('invalid signature', () => {
    expect(verifySignature('{"foo":"bar"}', 'sha256=deadbeef', SECRET)).toBe(false);
  });
  it('missing header', () => {
    expect(verifySignature('{}', undefined, SECRET)).toBe(false);
  });
  it('wrong prefix', () => {
    expect(verifySignature('{}', 'sha1=abc', SECRET)).toBe(false);
  });
  it('timing-safe (length mismatch)', () => {
    expect(verifySignature('{}', 'sha256=ab', SECRET)).toBe(false);
  });
});
