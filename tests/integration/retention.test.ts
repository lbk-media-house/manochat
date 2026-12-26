import { beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import {
  db, accounts, events, keywords, moderationActions, dedupSends, authAttempts, users, totpSetupPending
} from '@/lib/db';
import { readRetention, prune } from '@/worker/retention';
import { hasReceivedLink } from '@/lib/intent/signals';

const old = new Date('2020-01-01T00:00:00Z');
const recent = new Date();
let accountId: string;
let keywordId: string;

beforeEach(async () => {
  await db.execute(sql`truncate accounts, users, auth_attempts cascade`);
  const [account] = await db.insert(accounts).values({
    igUserId: 'demo', igUsername: 'demo', igAccessToken: '', metaAppId: 'demo', webhookVerifyToken: ''
  }).returning();
  accountId = account.id;
  const [keyword] = await db.insert(keywords).values({ accountId, primaryTerm: 'guia', dmMessage: 'Teste' }).returning();
  keywordId = keyword.id;
  const base = { accountId, fromIgUserId: 'visitante', eventType: 'comment', rawPayload: {}, receivedAt: old };
  await db.insert(events).values([
    ...['matched_sent', 'pending', 'held', 'future_status'].map(status => ({ ...base, status, processedAt: old })),
    { ...base, status: 'no_match', processedAt: recent },
    { ...base, status: 'deduped', receivedAt: recent, processedAt: recent }
  ]);
  for (const [key, date] of [['antigo', old], ['novo', recent]] as const) {
    await db.insert(moderationActions).values({ accountId, mediaId: 'post', commentId: key, verdict: 'keep', createdAt: date });
    await db.insert(dedupSends).values({ accountId, fromIgUserId: key, metaObjectId: 'post', keywordId, sentAt: date });
    const email = key + '@example.invalid';
    await db.insert(authAttempts).values({ email, success: false, attemptedAt: date });
    const [user] = await db.insert(users).values({ email, passwordHash: '', role: 'admin' }).returning();
    await db.insert(totpSetupPending).values({
      userId: user.id, secretEncrypted: '', backupCodesHashed: [],
      expiresAt: key === 'antigo' ? old : new Date(Date.now() + 60_000)
    });
  }
});

async function counts() {
  return Promise.all([events, moderationActions, dedupSends, authAttempts, totpSetupPending]
    .map(table => db.$count(table)));
}

describe('Retenção após instalar ou restaurar', () => {
  it('sem escolha explícita, só remove o cadastro provisório de segundo fator vencido', async () => {
    await prune(readRetention({}));
    await prune(readRetention({ MANOCHAT_RETENTION_EVENTS_DAYS: '' }));
    expect(await counts()).toEqual([6, 2, 2, 2, 1]);
    expect(await hasReceivedLink(accountId, 'antigo', keywordId)).toBe(true);
  });

  it('apaga apenas eventos encerrados e antigos, mantendo o bloqueio de reenvio', async () => {
    await prune(readRetention({ MANOCHAT_RETENTION_EVENTS_DAYS: '30' }));
    expect((await db.select().from(events)).map(e => e.status).sort())
      .toEqual(['deduped', 'future_status', 'held', 'no_match', 'pending']);
    expect(await counts()).toEqual([5, 2, 2, 2, 1]);
    expect(await hasReceivedLink(accountId, 'antigo', keywordId)).toBe(true);
  });

  it('aplica cada prazo separadamente e preserva os registros recentes', async () => {
    await prune(readRetention({ MANOCHAT_RETENTION_MODERATION_DAYS: '90' }));
    expect(await counts()).toEqual([6, 1, 2, 2, 1]);
    await prune(readRetention({ MANOCHAT_RETENTION_AUTH_DAYS: '7' }));
    expect(await counts()).toEqual([6, 1, 2, 1, 1]);
    await prune(readRetention({ MANOCHAT_RETENTION_DEDUP_DAYS: '365' }));
    expect(await counts()).toEqual([6, 1, 1, 1, 1]);
    expect(await hasReceivedLink(accountId, 'antigo', keywordId)).toBe(false);
    expect(await hasReceivedLink(accountId, 'novo', keywordId)).toBe(true);
  });

  it('respeita a duração escolhida e a última alteração da moderação', async () => {
    await db.execute(sql`update auth_attempts set attempted_at = now() - interval '10 days'`);
    await db.execute(sql`update moderation_actions set undone_at = now() where comment_id = 'antigo'`);
    await prune(readRetention({ MANOCHAT_RETENTION_AUTH_DAYS: '11', MANOCHAT_RETENTION_MODERATION_DAYS: '7' }));
    expect(await counts()).toEqual([6, 2, 2, 2, 1]);
    await prune(readRetention({ MANOCHAT_RETENTION_AUTH_DAYS: '9' }));
    expect(await counts()).toEqual([6, 2, 2, 0, 1]);
  });

  it('rejeita o conjunto inteiro antes de executar uma limpeza parcial', async () => {
    for (const value of ['0', '-1', '01', '1.5', ' 30', '1e2', '30d', '30\n', '1;select', '36501', '9'.repeat(500)]) {
      expect(() => readRetention({ MANOCHAT_RETENTION_EVENTS_DAYS: '1', MANOCHAT_RETENTION_AUTH_DAYS: value }))
        .toThrow(/MANOCHAT_RETENTION_AUTH_DAYS/);
    }
    expect(await counts()).toEqual([6, 2, 2, 2, 2]);
  });
});

it('inclui identificações e recebimentos de teste encerrados no prazo de eventos', async () => {
  const statuses = ['test_received', 'test_identified', 'test_blocked'];
  await db.insert(events).values(statuses.map(status => ({
    accountId, fromIgUserId: '100', eventType: 'dm', rawPayload: {}, status, receivedAt: old, processedAt: old
  })));
  await prune(readRetention({ MANOCHAT_RETENTION_EVENTS_DAYS: '30' }));
  expect((await db.select().from(events)).filter(e => statuses.includes(e.status))).toHaveLength(0);
});
