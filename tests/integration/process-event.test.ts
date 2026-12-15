import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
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
import { postCommentOnMedia } from '@/lib/meta/client';
import { invalidateCache } from '@/worker/keyword-cache';

let accountId: string;
let kwId: string;

beforeAll(async () => {
  process.env.MASTER_KEY = crypto.randomBytes(32).toString('hex');
  await db.delete(dedupSends); await db.delete(events); await db.delete(keywords); await db.delete(accounts);
  const [acc] = await db.insert(accounts).values({
    igUserId: '1000001', igUsername: 'conta_exemplo',
    igAccessToken: encrypt('synthetic-value'), metaAppId: '1000002',
    webhookVerifyToken: 'v'
  }).returning();
  accountId = acc.id;
  const [kw] = await db.insert(keywords).values({
    accountId, primaryTerm: 'preço', dmMessage: 'https://example.org', isActive: true, fuzzyEnabled: true
  }).returning();
  kwId = kw.id;
  invalidateCache();
});

afterEach(async () => { await db.delete(dedupSends); await db.delete(events); invalidateCache(); });

async function insertEvent(over: Partial<any> = {}): Promise<string> {
  const [e] = await db.insert(events).values({
    accountId, eventType: 'comment', metaEventId: 'cmt_' + Math.random(),
    metaObjectId: 'media_1', fromIgUserId: '999', rawText: 'preço',
    status: 'pending', rawPayload: {}, ...over
  }).returning();
  return e.id;
}

describe('processEvent', () => {
  it('matches and sends DM', async () => {
    const id = await insertEvent();
    await processEvent(id);
    const [e] = await db.select().from(events).where(eq(events.id, id));
    expect(e.status).toBe('matched_sent');
    expect(e.matchedKeywordId).toBe(kwId);
    expect(e.dmSentAt).not.toBeNull();
  });

  it('usa o comentário público padrão apenas se configurado', async () => {
    vi.mocked(postCommentOnMedia).mockClear();
    await db.insert(settings).values({accountId,defaultReplyText:'Confira sua caixa de entrada.'});
    try {
      await processEvent(await insertEvent());
      expect(postCommentOnMedia).toHaveBeenCalledWith('media_1','Confira sua caixa de entrada.',expect.any(String));
    } finally {
      await db.delete(settings).where(eq(settings.accountId,accountId));
    }
  });

  it('self-ignores own account', async () => {
    const id = await insertEvent({ fromIgUserId: '1000001' });
    await processEvent(id);
    const [e] = await db.select().from(events).where(eq(events.id, id));
    expect(e.status).toBe('self_ignored');
  });

  it('no_match for unrelated text', async () => {
    const id = await insertEvent({ rawText: 'oi tudo bem' });
    await processEvent(id);
    const [e] = await db.select().from(events).where(eq(events.id, id));
    expect(e.status).toBe('no_match');
  });

  it('holds second event for same user/keyword (guard: já recebeu)', async () => {
    const id1 = await insertEvent();
    await processEvent(id1);
    const id2 = await insertEvent();
    await processEvent(id2);
    const [e2] = await db.select().from(events).where(eq(events.id, id2));
    expect(e2.status).toBe('held');
    expect(e2.decisionReason).toBe('ja_recebeu');
  });

  it('matches case insensitive', async () => {
    const id = await insertEvent({ rawText: 'PREÇO!!' });
    await processEvent(id);
    const [e] = await db.select().from(events).where(eq(events.id, id));
    expect(e.status).toBe('matched_sent');
  });
});
