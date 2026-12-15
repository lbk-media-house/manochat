import { db, authAttempts } from '@/lib/db';
import { and, eq, gt, count } from 'drizzle-orm';

export const LOCKOUT_WINDOW_MIN = 15;
export const LOCKOUT_THRESHOLD = 5;

export async function recordAttempt(email: string, ip: string | null, success: boolean): Promise<void> {
  await db.insert(authAttempts).values({ email: email.toLowerCase(), ip, success });
}

export async function isLockedOut(email: string): Promise<boolean> {
  const since = new Date(Date.now() - LOCKOUT_WINDOW_MIN * 60_000);
  const [{ n }] = await db
    .select({ n: count() })
    .from(authAttempts)
    .where(and(
      eq(authAttempts.email, email.toLowerCase()),
      eq(authAttempts.success, false),
      gt(authAttempts.attemptedAt, since)
    ));
  return Number(n) >= LOCKOUT_THRESHOLD;
}

export function extractIp(headers: Record<string, string | string[] | undefined> | undefined): string | null {
  if (!headers) return null;
  const cf = headers['cf-connecting-ip'] ?? headers['CF-Connecting-IP'];
  if (typeof cf === 'string' && cf) return cf.slice(0, 45);
  const xff = headers['x-forwarded-for'] ?? headers['X-Forwarded-For'];
  const first = Array.isArray(xff) ? xff[0] : xff;
  if (typeof first === 'string' && first) return first.split(',')[0]!.trim().slice(0, 45);
  return null;
}
