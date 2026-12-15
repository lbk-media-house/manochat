import { TOTP, Secret } from 'otpauth';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import QRCode from 'qrcode';

const ISSUER = 'ManoChat';
const ALGO = 'SHA1';
const DIGITS = 6;
const PERIOD = 30;
const TOTP_WINDOW = 1;

export interface TotpSetup {
  secret: string;
  otpauthUrl: string;
  qrSvg: string;
  backupCodes: string[];
  backupCodesHashed: string[];
}

export function generateSecret(): string {
  return new Secret({ size: 20 }).base32;
}

export function buildTotp(secret: string): TOTP {
  return new TOTP({
    issuer: ISSUER,
    label: ISSUER,
    algorithm: ALGO,
    digits: DIGITS,
    period: PERIOD,
    secret: Secret.fromBase32(secret)
  });
}

export function otpauthUrl(secret: string, accountLabel: string): string {
  return buildTotp(secret).toString().replace(`label=${encodeURIComponent(ISSUER)}`, `label=${encodeURIComponent(`${ISSUER}:${accountLabel}`)}`);
}

export async function qrSvg(otpauthUrlStr: string): Promise<string> {
  return QRCode.toString(otpauthUrlStr, { type: 'svg', margin: 1, width: 220, errorCorrectionLevel: 'M' });
}

export function verifyTotp(secret: string, code: string): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const delta = buildTotp(secret).validate({ token: code, window: TOTP_WINDOW });
  return delta !== null;
}

function randomBackupCode(): string {
  const bytes = crypto.randomBytes(6);
  const hex = bytes.toString('hex').toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

export async function generateBackupCodes(n = 10): Promise<{ plain: string[]; hashed: string[] }> {
  const plain = Array.from({ length: n }, randomBackupCode);
  const hashed = await Promise.all(plain.map(c => bcrypt.hash(c, 8)));
  return { plain, hashed };
}

export async function consumeBackupCode(code: string, hashed: string[]): Promise<{ ok: boolean; remaining: string[] }> {
  const normalized = code.toUpperCase().replace(/\s+/g, '');
  if (!/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(normalized)) return { ok: false, remaining: hashed };
  for (let i = 0; i < hashed.length; i++) {
    if (await bcrypt.compare(normalized, hashed[i]!)) {
      const remaining = [...hashed.slice(0, i), ...hashed.slice(i + 1)];
      return { ok: true, remaining };
    }
  }
  return { ok: false, remaining: hashed };
}

export async function buildSetup(accountLabel: string): Promise<TotpSetup> {
  const secret = generateSecret();
  const url = otpauthUrl(secret, accountLabel);
  const svg = await qrSvg(url);
  const { plain, hashed } = await generateBackupCodes(10);
  return { secret, otpauthUrl: url, qrSvg: svg, backupCodes: plain, backupCodesHashed: hashed };
}
