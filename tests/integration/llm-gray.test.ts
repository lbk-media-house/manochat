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

vi.mock('@/lib/llm/classifier', () => ({ classifyIntent: vi.fn() }));

import { classifyIntent } from '@/lib/llm/classifier';
import { processEvent } from '@/worker/handlers/process-event';
import { invalidateCache } from '@/worker/keyword-cache';

const ACCOUNT_IG = '1000001';
const USER_IG = '77665544';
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
  await db.insert(keywords).values({
    accountId, primaryTerm: 'cadernoazul', dmMessage: 'https://example.org', isActive: true, fuzzyEnabled: true
  });
  await db.insert(settings).values({ accountId });
  invalidateCache();
});

beforeEach(async () => {
  await db.delete(dedupSends);
  await db.delete(events);
  vi.mocked(classifyIntent).mockReset();
});

const TEXTO_CINZA = 'Hoje vi um desenho no cadernoazul e achei interessante conversar sobre isso aqui depois';

async function inserirComentario(rawText: string, metaEventId: string) {
  const [ev] = await db.insert(events).values({
    accountId, eventType: 'comment', status: 'pending',
    fromIgUserId: USER_IG, metaObjectId: 'post_1', metaEventId,
    rawText, rawPayload: {}, receivedAt: new Date()
  }).returning();
  return ev.id;
}

describe('faixa cinza resolvida pelo classificador', () => {
  it('classificador diz pedido: envia e registra o motivo', async () => {
    vi.mocked(classifyIntent).mockResolvedValue('pedido');
    const id = await inserirComentario(TEXTO_CINZA, 'mid_g1');
    await processEvent(id);
    const [ev] = await db.select().from(events).where(eq(events.id, id));
    expect(ev.status).toBe('matched_sent');
    expect(ev.decisionReason).toBe('classificador_pedido');
  });

  it('classificador diz conversa: segura e registra o motivo', async () => {
    vi.mocked(classifyIntent).mockResolvedValue('conversa');
    const id = await inserirComentario(TEXTO_CINZA, 'mid_g2');
    await processEvent(id);
    const [ev] = await db.select().from(events).where(eq(events.id, id));
    expect(ev.status).toBe('held');
    expect(ev.decisionReason).toBe('classificador_conversa');
  });

  it('envio pelo classificador grava dedup e conta na keyword', async () => {
    vi.mocked(classifyIntent).mockResolvedValue('pedido');
    const id = await inserirComentario(TEXTO_CINZA, 'mid_g3');
    await processEvent(id);
    const rows = await db.select().from(dedupSends);
    expect(rows).toHaveLength(1);
  });

  it('não chama o classificador quando a decisão já é clara', async () => {
    vi.mocked(classifyIntent).mockResolvedValue('pedido');
    const id = await inserirComentario('cadernoazul', 'mid_g4');
    await processEvent(id);
    const [ev] = await db.select().from(events).where(eq(events.id, id));
    expect(ev.decisionReason).toBe('intencao_clara');
    expect(classifyIntent).not.toHaveBeenCalled();
  });
});
