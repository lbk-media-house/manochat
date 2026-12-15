import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import { db, accounts, keywords, events, dedupSends } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { hasReceivedLink, hasActiveHumanThread } from '@/lib/intent/signals';

const ACCOUNT_IG = '1000001';
const USER_IG = '99887766';

let accountId: string;
let keywordId: string;

beforeAll(async () => {
  process.env.MASTER_KEY = crypto.randomBytes(32).toString('hex');
  await db.delete(dedupSends); await db.delete(events); await db.delete(keywords); await db.delete(accounts);
  const [acc] = await db.insert(accounts).values({
    igUserId: ACCOUNT_IG, igUsername: 'conta_exemplo',
    igAccessToken: encrypt('synthetic-value'), metaAppId: '1000002', webhookVerifyToken: 'v'
  }).returning();
  accountId = acc.id;
  const [kw] = await db.insert(keywords).values({
    accountId, primaryTerm: 'amora', dmMessage: 'https://example.org', isActive: true, fuzzyEnabled: true
  }).returning();
  keywordId = kw.id;
});

beforeEach(async () => {
  await db.delete(dedupSends);
  await db.delete(events);
});

describe('hasReceivedLink', () => {
  it('false quando a pessoa nunca recebeu', async () => {
    expect(await hasReceivedLink(accountId, USER_IG, keywordId)).toBe(false);
  });

  it('true mesmo que o envio anterior tenha sido em outro post', async () => {
    await db.insert(dedupSends).values({ accountId, fromIgUserId: USER_IG, metaObjectId: 'post_antigo', keywordId });
    expect(await hasReceivedLink(accountId, USER_IG, keywordId)).toBe(true);
  });

  it('false para outra pessoa', async () => {
    await db.insert(dedupSends).values({ accountId, fromIgUserId: USER_IG, metaObjectId: 'post_1', keywordId });
    expect(await hasReceivedLink(accountId, 'outro_user', keywordId)).toBe(false);
  });
});

describe('hasActiveHumanThread', () => {
  const echo = (over: Partial<typeof events.$inferInsert> = {}) => ({
    accountId, eventType: 'dm', status: 'self_ignored',
    fromIgUserId: ACCOUNT_IG, metaObjectId: USER_IG,
    metaEventId: 'mid_humano_1', rawText: 'Uma conversa de exemplo sobre arte',
    rawPayload: {}, receivedAt: new Date(Date.now() - 60_000), ...over
  });

  it('false quando não houve mensagem da conta', async () => {
    expect(await hasActiveHumanThread(accountId, USER_IG, 24)).toBe(false);
  });

  it('true quando a conta mandou mensagem manual na janela', async () => {
    await db.insert(events).values(echo());
    expect(await hasActiveHumanThread(accountId, USER_IG, 24)).toBe(true);
  });

  it('false quando o echo é de um envio automático do próprio sistema', async () => {
    await db.insert(events).values(echo({ metaEventId: 'mid_automatico' }));
    await db.insert(events).values({
      accountId, eventType: 'comment', status: 'matched_sent',
      fromIgUserId: USER_IG, metaEventId: 'cmt_1', metaObjectId: 'post_1',
      metaDmMessageId: 'mid_automatico', matchedKeywordId: keywordId,
      rawText: 'amora', rawPayload: {}, receivedAt: new Date()
    });
    expect(await hasActiveHumanThread(accountId, USER_IG, 24)).toBe(false);
  });

  it('false quando a mensagem manual está fora da janela', async () => {
    const antiga = new Date(Date.now() - 48 * 3600 * 1000);
    await db.insert(events).values(echo({ receivedAt: antiga }));
    expect(await hasActiveHumanThread(accountId, USER_IG, 24)).toBe(false);
  });

  it('false para conversa com outra pessoa', async () => {
    await db.insert(events).values(echo({ metaObjectId: 'outro_user' }));
    expect(await hasActiveHumanThread(accountId, USER_IG, 24)).toBe(false);
  });

  it('ancora a janela no `now` recebido, não no relógio', async () => {
    const referencia = new Date(Date.now() - 90 * 24 * 3600 * 1000);
    const duasHorasAntes = new Date(referencia.getTime() - 2 * 3600 * 1000);
    await db.insert(events).values(echo({ receivedAt: duasHorasAntes }));

    expect(await hasActiveHumanThread(accountId, USER_IG, 24)).toBe(false);
    expect(await hasActiveHumanThread(accountId, USER_IG, 24, referencia)).toBe(true);
  });

  it('não enxerga conversa posterior ao `now`', async () => {
    const referencia = new Date(Date.now() - 90 * 24 * 3600 * 1000);
    await db.insert(events).values(echo({ receivedAt: new Date() }));
    expect(await hasActiveHumanThread(accountId, USER_IG, 24, referencia)).toBe(false);
  });
});
