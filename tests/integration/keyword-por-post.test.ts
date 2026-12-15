import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import crypto from 'node:crypto';
import { db, accounts, keywords, events, dedupSends, settings } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { eq } from 'drizzle-orm';

vi.mock('@/lib/meta/client', () => ({
  sendDmToCommenter: vi.fn(async () => ({ messageId: 'mock_msg_1' })),
  sendDmToUser: vi.fn(async () => ({ messageId: 'mock_msg_2' })),
  postCommentOnMedia: vi.fn(async () => ({ commentId: 'mock_cmt_1' })),
  MetaError: class extends Error { constructor(public code:number,public type:string,m:string,public httpStatus:number){super(m)} isTokenInvalid(){return false} isRateLimit(){return false} }
}));

import { processEvent } from '@/worker/handlers/process-event';
import { invalidateCache } from '@/worker/keyword-cache';

const ACCOUNT_IG = '1000001';
const USER = '11223344';
const POST_A = 'media_aaa';
const POST_B = 'media_bbb';

let accountId: string;

beforeAll(async () => {
  process.env.MASTER_KEY = crypto.randomBytes(32).toString('hex');
  await db.delete(dedupSends); await db.delete(events); await db.delete(settings);
  await db.delete(keywords); await db.delete(accounts);
  const [acc] = await db.insert(accounts).values({
    igUserId: ACCOUNT_IG, igUsername: 'conta_exemplo',
    igAccessToken: encrypt('synthetic-value'), metaAppId: '1000002', webhookVerifyToken: 'v'
  }).returning();
  accountId = acc.id;

  await db.insert(keywords).values([
    { accountId, primaryTerm: 'copa', mediaId: POST_A, dmMessage: 'LINK-A', isActive: true, fuzzyEnabled: false },
    { accountId, primaryTerm: 'copa', mediaId: POST_B, dmMessage: 'LINK-B', isActive: true, fuzzyEnabled: false },
    { accountId, primaryTerm: 'copa', mediaId: ACCOUNT_IG, dmMessage: 'LINK-ACCOUNT-TRAP', isActive: true, fuzzyEnabled: false },
    { accountId, primaryTerm: 'copa', mediaId: null, dmMessage: 'LINK-GLOBAL', isActive: true, fuzzyEnabled: false }
  ]);
  await db.insert(settings).values({ accountId });
  invalidateCache();
});

beforeEach(async () => {
  await db.delete(dedupSends);
  await db.delete(events);
  invalidateCache();
});

async function processarComentario(mediaId: string, metaEventId: string, fromUser = USER) {
  const [ev] = await db.insert(events).values({
    accountId, eventType: 'comment', status: 'pending',
    fromIgUserId: fromUser, metaObjectId: mediaId, metaEventId,
    rawText: 'copa', rawPayload: {}, receivedAt: new Date()
  }).returning();
  await processEvent(ev.id);
  const [row] = await db.select().from(events).where(eq(events.id, ev.id));
  const [kw] = await db.select().from(keywords).where(eq(keywords.id, row.matchedKeywordId!));
  return { event: row, keyword: kw };
}

describe('keyword presa a uma publicação', () => {
  it('post A casa com a keyword do post A', async () => {
    const { event, keyword } = await processarComentario(POST_A, 'mid_a');
    expect(event.status).toBe('matched_sent');
    expect(keyword.dmMessage).toBe('LINK-A');
  });

  it('post B casa com a keyword do post B - mesma palavra, link diferente', async () => {
    const { event, keyword } = await processarComentario(POST_B, 'mid_b', '99999');
    expect(event.status).toBe('matched_sent');
    expect(keyword.dmMessage).toBe('LINK-B');
  });

  it('post sem regra específica cai na global', async () => {
    const { event, keyword } = await processarComentario('media_zzz', 'mid_c', '88888');
    expect(event.status).toBe('matched_sent');
    expect(keyword.dmMessage).toBe('LINK-GLOBAL');
  });

  it('DM usa a global, nunca a de um post', async () => {
    const [ev] = await db.insert(events).values({
      accountId, eventType: 'dm', status: 'pending',
      fromIgUserId: '77777', metaObjectId: ACCOUNT_IG, metaEventId: 'mid_d',
      rawText: 'copa', rawPayload: {}, receivedAt: new Date()
    }).returning();
    await processEvent(ev.id);
    const [row] = await db.select().from(events).where(eq(events.id, ev.id));
    const [kw] = await db.select().from(keywords).where(eq(keywords.id, row.matchedKeywordId!));
    expect(kw.dmMessage).toBe('LINK-GLOBAL');
  });
});
