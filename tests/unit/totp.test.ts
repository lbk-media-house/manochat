import { describe, it, expect } from 'vitest';
import {
  generateSecret,
  buildTotp,
  verifyTotp,
  generateBackupCodes,
  consumeBackupCode,
  buildSetup
} from '@/lib/totp';

describe('totp', () => {
  it('generates a base32 secret of correct length', () => {
    const s = generateSecret();
    expect(s).toMatch(/^[A-Z2-7]+$/);
    expect(s.length).toBe(32);
  });

  it('verifies a valid current code', () => {
    const secret = generateSecret();
    const code = buildTotp(secret).generate();
    expect(verifyTotp(secret, code)).toBe(true);
  });

  it('rejects malformed codes', () => {
    const secret = generateSecret();
    expect(verifyTotp(secret, '12345')).toBe(false);
    expect(verifyTotp(secret, 'abcdef')).toBe(false);
    expect(verifyTotp(secret, '1234567')).toBe(false);
    expect(verifyTotp(secret, '')).toBe(false);
  });

  it('rejects code from a different secret', () => {
    const a = generateSecret();
    const b = generateSecret();
    const code = buildTotp(a).generate();
    expect(verifyTotp(b, code)).toBe(false);
  });

  it('generates 10 unique formatted backup codes with bcrypt hashes', async () => {
    const { plain, hashed } = await generateBackupCodes(10);
    expect(plain).toHaveLength(10);
    expect(hashed).toHaveLength(10);
    expect(new Set(plain).size).toBe(10);
    for (const c of plain) expect(c).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    for (const h of hashed) expect(h.startsWith('$2')).toBe(true);
  });

  it('consumes a valid backup code and removes it from the array', async () => {
    const { plain, hashed } = await generateBackupCodes(3);
    const first = plain[0]!;
    const res = await consumeBackupCode(first, hashed);
    expect(res.ok).toBe(true);
    expect(res.remaining).toHaveLength(2);
    const second = await consumeBackupCode(first, res.remaining);
    expect(second.ok).toBe(false);
  });

  it('accepts backup code in lowercase or with spaces', async () => {
    const { plain, hashed } = await generateBackupCodes(2);
    const code = plain[0]!.toLowerCase().replace('-', ' - ');
    const res = await consumeBackupCode(code, hashed);
    expect(res.ok).toBe(true);
  });

  it('rejects unknown backup codes', async () => {
    const { hashed } = await generateBackupCodes(3);
    const res = await consumeBackupCode('AAAA-BBBB-CCCC', hashed);
    expect(res.ok).toBe(false);
    expect(res.remaining).toHaveLength(3);
  });

  it('buildSetup returns SVG QR + plain + hashed backup codes', async () => {
    const setup = await buildSetup('test@example.com');
    expect(setup.secret).toMatch(/^[A-Z2-7]+$/);
    expect(setup.otpauthUrl).toMatch(/^otpauth:\/\/totp\/ManoChat/);
    expect(setup.qrSvg.startsWith('<svg')).toBe(true);
    expect(setup.backupCodes).toHaveLength(10);
    expect(setup.backupCodesHashed).toHaveLength(10);
  });
});
