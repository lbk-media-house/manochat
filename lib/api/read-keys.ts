import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { db, readKeys } from '@/lib/db';
import { rateLimit } from '@/lib/api/rate-limit';
import { extractIp } from '@/lib/auth-attempts';
import { byAdmin } from '@/lib/team';

const PER_MINUTE = 120;
const hashOf = (key: string) => createHash('sha256').update(key).digest('hex');

export async function createReadKey(name: string, days: number, createdBy: string) {
  const key = 'mano_' + randomBytes(32).toString('base64url');
  await db.insert(readKeys).values({ name, createdBy, hash: hashOf(key), expiresAt: sql`now() + make_interval(days => ${days})` });
  return key;
}

const refuse = (status: number, error: string, headers?: HeadersInit) => Response.json({ error }, { status, headers });
const tooMany = () => refuse(429, 'rate_limited', { 'Retry-After': '60' });

/** Resposta de recusa, ou null se a chave vale. */
export async function refuseReader(req: Request) {
  const key = /^Bearer (mano_[\w-]{43})$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  const [known] = key ? await db.update(readKeys).set({ lastUsedAt: sql`now()` })
    .where(and(eq(readKeys.hash, hashOf(key)), gt(readKeys.expiresAt, sql`now()`), or(isNull(readKeys.createdBy), byAdmin(readKeys.createdBy)))).returning({ id: readKeys.id }) : [];
  if (known) return rateLimit('read-key:' + known.id, PER_MINUTE, 60_000) ? null : tooMany();
  // Só conta por IP quem não tem chave. Dois sistemas podem sair pelo mesmo endereço.
  const ip = extractIp(Object.fromEntries(req.headers)) ?? 'unknown';
  return rateLimit('read-ip:' + ip, PER_MINUTE, 60_000) ? refuse(401, 'unauthorized', { 'WWW-Authenticate': 'Bearer' }) : tooMany();
}
