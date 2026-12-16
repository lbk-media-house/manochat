'use server';
import { type Transaction, db, settings, accounts, events } from '@/lib/db';
import { intentModes } from '@/lib/intent/types';
import { reviewLines, validReviewPhrases } from '@/lib/intent/phrases';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { connectedMode, inviteHash, matchingInstallation, visitorId } from '@/lib/test-visitors';
import { and, eq, inArray, isNotNull, isNull, notInArray, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { identify } from '@/lib/ig/connection';
import { encrypt } from '@/lib/crypto';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

async function requireAuth() {
  const s = await getServerSession(authOptions);
  if (!s?.user) throw new Error('unauthorized');
}

const preferences = z.object({
  globalUserCooldownH: z.number().int().min(0).max(720).nullable(),
  defaultReplyText: z.string().max(1000).nullable(),
  conversationWindowH: z.number().int().min(1).max(168),
  intentMode: z.enum(intentModes),
  reviewPhrases: z.string().max(6100).refine(validReviewPhrases).transform(reviewLines)
}).strict();

export async function updateSettings(accountId: string, data: unknown) {
  await requireAuth();
  const parsed = preferences.parse(data);
  const values = { ...parsed, intentGuardEnabled: parsed.intentMode !== 'any', updatedAt: new Date() };
  await db.insert(settings).values({ accountId, ...values })
    .onConflictDoUpdate({ target: settings.accountId, set: values });
  revalidatePath('/settings');
}

export async function rotateToken(accountId: string, newToken: string) {
  await requireAuth();
  if (!connectedMode()) throw new Error('Apenas para uma conta conectada');
  const [acc] = await db.select().from(accounts).where(eq(accounts.id, accountId));
  if (!acc || !matchingInstallation(acc)) throw new Error('Conta indisponível');
  const owner = await identify(newToken, acc.igUserId);
  await db.update(accounts).set({
    igAccessToken: encrypt(newToken.trim()), igUsername:owner.username, isActive:true,
    tokenExpiresAt: null,
    updatedAt: new Date()
  }).where(eq(accounts.id, accountId));
  revalidatePath('/settings');
}

export async function revokeToken(accountId: string) {
  await requireAuth();
  if (!connectedMode()) throw new Error('Modo de demonstração');
  const test = process.env.MANOCHAT_MODE === 'test';
  await db.transaction(async tx => {
    const result = await tx.update(accounts).set({
      igAccessToken: encrypt('REVOKED'), tokenExpiresAt: new Date(0), isActive: false, updatedAt: new Date(),
      ...(test && { testReplies: false, testSince: null, testInviteHash: null, testInviteExpires: null,
        testRevision: sql`${accounts.testRevision} + 1` })
    }).where(and(eq(accounts.id, accountId), test ? isNotNull(accounts.testVisitorIds) : isNull(accounts.testVisitorIds)))
      .returning({ id: accounts.id });
    if (test && result.length) await blockTestQueue(tx, accountId);
  });
  revalidatePath('/', 'layout');
}

async function blockTestQueue(tx: Transaction, accountId: string) {
  await tx.update(events).set({ status: 'test_blocked', forceRequested: null, processedAt: new Date() })
    .where(and(eq(events.accountId, accountId), inArray(events.status, ['pending', 'held'])));
}

const visitorSettings = z.object({
  revision: z.number().int().nonnegative().max(2147483646),
  ids: z.string().max(1800).transform(text => text.split('\n').map(id => id.trim()).filter(Boolean))
    .pipe(z.array(z.string().regex(visitorId)).max(50)),
  replies: z.boolean()
}).strict();

function currentTest(accountId: string, revision: number) {
  return and(eq(accounts.id, accountId), eq(accounts.testRevision, revision), isNotNull(accounts.testVisitorIds));
}

export async function saveTestVisitors(accountId: string, input: unknown) {
  await requireAuth();
  const parsed = visitorSettings.safeParse(input);
  if (process.env.MANOCHAT_MODE !== 'test' || !parsed.success || !z.string().uuid().safeParse(accountId).success) return false;
  const { ids, replies, revision } = parsed.data;
  if (replies && !ids.length) return false;
  const saved = await db.transaction(async tx => {
    const changed = await tx.update(accounts).set({
      testVisitorIds: [...new Set(ids)], testReplies: replies, testRevision: revision + 1,
      testSince: sql`clock_timestamp()`,
      testInviteHash: null, testInviteExpires: null
    }).where(and(currentTest(accountId, revision), replies ? eq(accounts.isActive, true) : undefined, notInArray(accounts.igUserId, ids))).returning({ id: accounts.id });
    if (!changed.length) return false;
    await blockTestQueue(tx, accountId);
    return true;
  });
  if (!saved) return false;
  revalidatePath('/', 'layout');
  return true;
}

export async function createVisitorInvite(accountId: string, revision: number) {
  await requireAuth();
  if (process.env.MANOCHAT_MODE !== 'test' || !z.string().uuid().safeParse(accountId).success ||
      !visitorSettings.shape.revision.safeParse(revision).success) return '';
  const code = 'mc' + randomBytes(16).toString('hex');
  const saved = await db.update(accounts).set({
    testInviteHash: inviteHash(code), testInviteExpires: new Date(Date.now() + 10 * 60_000)
  }).where(and(currentTest(accountId, revision), eq(accounts.isActive, true), eq(accounts.testReplies, false)))
    .returning({ id: accounts.id });
  return saved.length ? code : '';
}
