'use server';
import { type Transaction, db, settings, accounts, events } from '@/lib/db';
import { intentModes } from '@/lib/intent/types';
import { reviewLines, validReviewPhrases } from '@/lib/intent/phrases';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { connectedMode, inviteHash, matchingInstallation, visitorId } from '@/lib/test-visitors';
import { and, asc, eq, inArray, isNotNull, isNull, ne, notInArray, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { identifyAll, subscribeAccount, type Owner } from '@/lib/ig/connection';
import { decrypt, encrypt } from '@/lib/crypto';
import { getBoss, QUEUE_SYNC_MEDIA } from '@/lib/queue/boss';
import { logger } from '@/lib/logger';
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
  const names = new Map((await identifyAll(newToken)).map(owner => [owner.user_id, owner.username]));
  if (!names.has(acc.igUserId)) throw new Error('O token pertence a outra conta.');
  const replaced = [acc];
  if (acc.igLogin === 'unified') {
    // O token do usuário do sistema pode atender várias contas. Revogar o antigo derrubaria as que ficassem com ele.
    const previous = decrypt(acc.igAccessToken);
    const others = await db.select().from(accounts).where(and(eq(accounts.isActive, true), ne(accounts.id, acc.id)));
    replaced.push(...others.filter(other => names.has(other.igUserId) && decrypt(other.igAccessToken) === previous));
  }
  await db.transaction(async tx => {
    for (const { id, igUserId, igAccessToken } of replaced) {
      const saved = await tx.update(accounts).set({
        igAccessToken: encrypt(newToken.trim()), igUsername: names.get(igUserId)!, isActive: true,
        tokenExpiresAt: null, metricsAllowed: null, validatedAt: new Date(), updatedAt: new Date()
      // Desconectar troca o token guardado. O que foi feito durante a consulta à Meta tem precedência.
      }).where(and(eq(accounts.id, id), eq(accounts.igAccessToken, igAccessToken))).returning({ id: accounts.id });
      if (id === acc.id && !saved.length) throw new Error('A conta mudou durante a troca. Tente de novo.');
    }
  });
  // O novo token pode trazer a permissão de métricas que faltava.
  if (process.env.MANOCHAT_MODE === 'live') for (const { id } of replaced) await requestSync(id);
  revalidatePath('/', 'layout');
}

const tokenInput = z.string().trim().min(1).max(4096);
const chosenIds = z.array(z.string().regex(/^\d{1,32}$/)).min(1).max(500);

async function authorized(token: unknown) {
  if (process.env.MANOCHAT_MODE !== 'live') return null;
  const parsed = tokenInput.safeParse(token);
  if (!parsed.success) return null;
  try {
    return { token: parsed.data, owners: await identifyAll(parsed.data) };
  } catch {
    // A resposta da Meta pode reproduzir a credencial.
    return null;
  }
}

export async function findAccounts(token: unknown) {
  await requireAuth();
  const access = await authorized(token);
  if (!access) return null;
  const known = new Set((await db.select({ igUserId: accounts.igUserId }).from(accounts)).map(row => row.igUserId));
  return access.owners.map(owner => ({ id: owner.user_id, username: owner.username, connected: known.has(owner.user_id) }));
}

async function addAccounts(owners: Owner[], token: string) {
  try {
    return await db.transaction(async tx => {
      const [base] = await tx.select().from(accounts).orderBy(asc(accounts.createdAt), asc(accounts.id)).limit(1);
      if (!base || !matchingInstallation(base)) return [];
      const rows = await tx.insert(accounts).values(owners.map(owner => ({
        igLogin: base.igLogin, metaAppId: base.metaAppId, webhookVerifyToken: base.webhookVerifyToken,
        igUserId: owner.user_id, igUsername: owner.username, igAccessToken: encrypt(token), validatedAt: new Date()
      }))).onConflictDoNothing({ target: accounts.igUserId }).returning();
      if (rows.length) await tx.insert(settings).values(rows.map(row => ({ accountId: row.id })));
      return rows;
    });
  } catch {
    // O erro do banco traz os valores da consulta, inclusive o verificador do webhook.
    logger.error('Falha ao gravar as contas conectadas');
    return null;
  }
}

export async function connectAccounts(token: unknown, ids: unknown) {
  await requireAuth();
  const chosen = chosenIds.safeParse(ids);
  const access = chosen.success ? await authorized(token) : null;
  if (!chosen.success || !access) return null;
  const owners = access.owners.filter(owner => chosen.data.includes(owner.user_id));
  if (owners.length !== new Set(chosen.data).size) return null;

  const added = await addAccounts(owners, access.token);
  if (!added) return null;

  const unsubscribed: string[] = [];
  for (const account of added) {
    if (!await subscribed(account.id, account.igUserId, access.token)) unsubscribed.push(account.igUsername);
    await requestSync(account.id);
  }
  revalidatePath('/', 'layout');
  return { connected: added.map(account => account.igUsername), unsubscribed };
}

async function requestSync(accountId: string) {
  try {
    const boss = await getBoss();
    // Vencido o prazo, a fila repete a tarefa sem interromper a primeira. Ele cobre a leitura inteira.
    await boss.send(QUEUE_SYNC_MEDIA, { accountId }, { expireInSeconds: 3600, retryLimit: 1 });
  } catch {
    logger.warn({ accountId }, 'As publicações serão lidas na próxima sincronização');
  }
}

async function subscribed(accountId: string, igUserId: string, token: string) {
  try {
    await subscribeAccount(igUserId, token);
    return true;
  } catch {
    logger.warn({ accountId }, 'A Meta não confirmou a inscrição da conta');
    return false;
  }
}

export async function subscribe(accountId: string) {
  await requireAuth();
  if (process.env.MANOCHAT_MODE !== 'live' || !z.string().uuid().safeParse(accountId).success) return false;
  const [account] = await db.select().from(accounts).where(and(eq(accounts.id, accountId), eq(accounts.isActive, true)));
  if (!account || !matchingInstallation(account)) return false;
  return subscribed(account.id, account.igUserId, decrypt(account.igAccessToken));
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
