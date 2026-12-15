'use server';
import { db, users, totpSetupPending } from '@/lib/db';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { encrypt, decrypt } from '@/lib/crypto';
import { buildSetup, verifyTotp, consumeBackupCode, type TotpSetup } from '@/lib/totp';

const SETUP_TTL_MIN = 10;

async function requireUser() {
  const s = await getServerSession(authOptions);
  if (!s?.user?.email) throw new Error('unauthorized');
  const [u] = await db.select().from(users).where(eq(users.email, s.user.email)).limit(1);
  if (!u) throw new Error('user not found');
  return u;
}

export async function startTotpSetup(): Promise<{ qrSvg: string; secret: string; backupCodes: string[] }> {
  const u = await requireUser();
  if (u.totpEnabled) throw new Error('2FA já está ativado. Desative primeiro.');
  const setup: TotpSetup = await buildSetup(u.email);
  const expiresAt = new Date(Date.now() + SETUP_TTL_MIN * 60_000);
  await db.delete(totpSetupPending).where(eq(totpSetupPending.userId, u.id));
  await db.insert(totpSetupPending).values({
    userId: u.id,
    secretEncrypted: encrypt(setup.secret),
    backupCodesHashed: setup.backupCodesHashed,
    expiresAt
  });
  return { qrSvg: setup.qrSvg, secret: setup.secret, backupCodes: setup.backupCodes };
}

export async function confirmTotpSetup(code: string): Promise<{ ok: boolean; error?: string }> {
  const u = await requireUser();
  if (u.totpEnabled) return { ok: false, error: '2FA já ativado.' };
  const [pending] = await db.select().from(totpSetupPending)
    .where(eq(totpSetupPending.userId, u.id))
    .limit(1);
  if (!pending) return { ok: false, error: 'Setup expirado. Recomece.' };
  if (pending.expiresAt < new Date()) {
    await db.delete(totpSetupPending).where(eq(totpSetupPending.userId, u.id));
    return { ok: false, error: 'Setup expirou (10min). Recomece.' };
  }
  const secret = decrypt(pending.secretEncrypted);
  if (!verifyTotp(secret, code.trim())) return { ok: false, error: 'Código inválido. Tente o próximo.' };
  await db.update(users).set({
    totpSecret: pending.secretEncrypted,
    totpEnabled: true,
    totpBackupCodes: pending.backupCodesHashed
  }).where(eq(users.id, u.id));
  await db.delete(totpSetupPending).where(eq(totpSetupPending.userId, u.id));
  revalidatePath('/settings');
  return { ok: true };
}

export async function disableTotp(code: string): Promise<{ ok: boolean; error?: string }> {
  const u = await requireUser();
  if (!u.totpEnabled || !u.totpSecret) return { ok: false, error: '2FA não está ativo.' };
  const trimmed = code.trim();
  let valid = false;
  if (/^\d{6}$/.test(trimmed)) {
    valid = verifyTotp(decrypt(u.totpSecret), trimmed);
  } else if (u.totpBackupCodes && u.totpBackupCodes.length > 0) {
    const r = await consumeBackupCode(trimmed, u.totpBackupCodes);
    valid = r.ok;
  }
  if (!valid) return { ok: false, error: 'Código inválido.' };
  await db.update(users).set({
    totpSecret: null,
    totpEnabled: false,
    totpBackupCodes: null
  }).where(eq(users.id, u.id));
  await db.delete(totpSetupPending).where(eq(totpSetupPending.userId, u.id));
  revalidatePath('/settings');
  return { ok: true };
}

export async function cancelTotpSetup(): Promise<void> {
  const u = await requireUser();
  await db.delete(totpSetupPending).where(eq(totpSetupPending.userId, u.id));
  revalidatePath('/settings');
}
