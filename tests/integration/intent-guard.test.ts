import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import crypto from 'node:crypto';
import { db, accounts, keywords, events, dedupSends, settings } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { and, eq } from 'drizzle-orm';

vi.mock('@/lib/meta/client', () => ({
  sendDmToCommenter: vi.fn(async () => ({ messageId: 'mock_msg_1' })),
  sendDmToUser: vi.fn(async () => ({ messageId: 'mock_msg_2' })),
  postCommentOnMedia: vi.fn(async () => ({ commentId: 'mock_cmt_1' })),
  MetaError: class extends Error { constructor(public code:number,public type:string,m:string,public httpStatus:number){super(m)} isTokenInvalid(){return false} isRateLimit(){return false} }
}));

const { bossSend } = vi.hoisted(() => ({ bossSend: vi.fn(async () => 'job_id_1') }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { email: 'admin@example.org' } })) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/queue/boss', () => ({ QUEUE_PROCESS_EVENT: 'process-event', getBoss: vi.fn(async () => ({ send: bossSend })) }));

import { processEvent } from '@/worker/handlers/process-event';
import { sendDmToCommenter, sendDmToUser } from '@/lib/meta/client';
import { releaseEvent } from '@/app/(admin)/events/actions';

const ACCOUNT_IG = '1000001';
const USER_IG = '55443322';
let accountId: string;
let keywordId: string;

beforeAll(async () => {
  process.env.MASTER_KEY = crypto.randomBytes(32).toString('hex');
  await db.delete(dedupSends); await db.delete(events); await db.delete(settings);
  await db.delete(keywords); await db.delete(accounts);
  const [acc] = await db.insert(accounts).values({
    igUserId: ACCOUNT_IG, igUsername: 'conta_exemplo',
    igAccessToken: encrypt('synthetic-value'), metaAppId: '1000002', webhookVerifyToken: 'v'
  }).returning();
  accountId = acc.id;
  const [kw] = await db.insert(keywords).values({
    accountId, primaryTerm: 'gentez', dmMessage: 'https://example.org', isActive: true, fuzzyEnabled: true
  }).returning();
  keywordId = kw.id;
  await db.insert(settings).values({ accountId });
});

beforeEach(async () => {
  await db.delete(dedupSends);
  await db.delete(events);
});

async function inserirDm(rawText: string, metaEventId: string) {
  const [ev] = await db.insert(events).values({
    accountId, eventType: 'dm', status: 'pending',
    fromIgUserId: USER_IG, metaObjectId: ACCOUNT_IG, metaEventId,
    rawText, rawPayload: {}, receivedAt: new Date()
  }).returning();
  return ev.id;
}

describe('guard de intenção no worker', () => {
  it('segura conversa que casou por semelhança com outro termo', async () => {
    const id = await inserirDm('A gente está de férias no litoral', 'mid_1');
    await processEvent(id);
    const [ev] = await db.select().from(events).where(eq(events.id, id));
    expect(ev.status).toBe('held');
    expect(ev.decisionReason).toBe('aproximada');
    expect(ev.matchedKeywordId).toBe(keywordId);
    expect(ev.decisionSignals).toMatchObject({ matchedToken: 'gente', kind: 'fuzzy' });
  });

  it('envia quando a mensagem é só a palavra', async () => {
    const id = await inserirDm('gentez', 'mid_2');
    await processEvent(id);
    const [ev] = await db.select().from(events).where(eq(events.id, id));
    expect(ev.status).toBe('matched_sent');
    expect(ev.decisionReason).toBe('intencao_clara');
  });

  it('segura o segundo envio do mesmo link para a mesma pessoa', async () => {
    const primeiro = await inserirDm('gentez', 'mid_3');
    await processEvent(primeiro);
    const segundo = await inserirDm('gentez', 'mid_4');
    await processEvent(segundo);
    const [ev] = await db.select().from(events).where(eq(events.id, segundo));
    expect(ev.status).toBe('held');
    expect(ev.decisionReason).toBe('ja_recebeu');
  });

  it('force ignora o guard e envia', async () => {
    const primeiro = await inserirDm('gentez', 'mid_5');
    await processEvent(primeiro);
    const segundo = await inserirDm('gentez', 'mid_6');
    await processEvent(segundo);
    await releaseEvent(segundo);
    await processEvent(segundo);
    const [ev] = await db.select().from(events).where(eq(events.id, segundo));
    expect(ev.status).toBe('matched_sent');
  });

  it('guard desligado nas settings volta ao comportamento antigo', async () => {
    await db.update(settings).set({ intentGuardEnabled: false }).where(eq(settings.accountId, accountId));
    const id = await inserirDm('A gente está de férias no litoral', 'mid_7');
    await processEvent(id);
    const [ev] = await db.select().from(events).where(eq(events.id, id));
    expect(ev.status).toBe('matched_sent');
    await db.update(settings).set({ intentGuardEnabled: true }).where(eq(settings.accountId, accountId));
  });

  it('sem force, uma linha de dedup criada durante o envio (corrida real) faz o insert final estourar em vez de sobrescrever o sentAt', async () => {
    const metaObjectId = 'media_race_1';
    const [ev] = await db.insert(events).values({
      accountId, eventType: 'comment', status: 'pending',
      fromIgUserId: USER_IG, metaObjectId, metaEventId: 'mid_race_1',
      rawText: 'gentez', rawPayload: {}, receivedAt: new Date()
    }).returning();

    const raceSentAt = new Date('2020-01-01T00:00:00.000Z');
    vi.mocked(sendDmToCommenter).mockImplementationOnce(async () => {
      await db.insert(dedupSends).values({ accountId, fromIgUserId: USER_IG, metaObjectId, keywordId, sentAt: raceSentAt });
      return { messageId: 'mock_msg_race' };
    });

    await expect(processEvent(ev.id)).rejects.toThrow();

    const dedupRows = await db.select().from(dedupSends).where(and(
      eq(dedupSends.accountId, accountId),
      eq(dedupSends.fromIgUserId, USER_IG),
      eq(dedupSends.metaObjectId, metaObjectId),
      eq(dedupSends.keywordId, keywordId)
    ));
    expect(dedupRows.length).toBe(1);
    expect(dedupRows[0].sentAt.toISOString()).toBe(raceSentAt.toISOString());

    const [finalEv] = await db.select().from(events).where(eq(events.id, ev.id));
    expect(finalEv.status).not.toBe('matched_sent');
  });
});


async function segurarPorJaRecebeu(sufixo: string): Promise<string> {
  const primeiro = await inserirDm('gentez', `mid_${sufixo}_a`);
  await processEvent(primeiro);
  const segundo = await inserirDm('gentez', `mid_${sufixo}_b`);
  await processEvent(segundo);
  const [held] = await db.select().from(events).where(eq(events.id, segundo));
  expect(held.status).toBe('held');
  expect(held.decisionReason).toBe('ja_recebeu');
  vi.mocked(sendDmToUser).mockClear();
  return segundo;
}

describe('liberação manual de evento segurado', () => {
  beforeEach(() => {
    bossSend.mockClear();
    vi.mocked(sendDmToUser).mockClear();
  });

  it('envia mesmo quando o job chega sem force (reconciler re-enfileirando)', async () => {
    const id = await segurarPorJaRecebeu('rec');

    await releaseEvent(id);

    const [liberado] = await db.select().from(events).where(eq(events.id, id));
    expect(liberado.status).toBe('pending');
    expect(liberado.forceRequested).toBe(true);
    expect(liberado.decisionSignals).toBeNull();
    expect(liberado.decisionReason).toBeNull();

    await processEvent(id);

    const [ev] = await db.select().from(events).where(eq(events.id, id));
    expect(ev.status).toBe('matched_sent');
    expect(ev.decisionReason).toBe('forcado');
    expect(ev.forceRequested).toBeNull();
    expect(vi.mocked(sendDmToUser)).toHaveBeenCalledTimes(1);
  });

  it('liberar duas vezes enfileira um job só e envia uma vez só', async () => {
    const id = await segurarPorJaRecebeu('dbl');

    await releaseEvent(id);
    await expect(releaseEvent(id)).rejects.toThrow('evento não está segurado');
    expect(bossSend).toHaveBeenCalledTimes(1);

    expect(bossSend).toHaveBeenCalledWith('process-event', { eventId: id });
    await processEvent(id);
    await processEvent(id);

    expect(vi.mocked(sendDmToUser)).toHaveBeenCalledTimes(1);
    const [ev] = await db.select().from(events).where(eq(events.id, id));
    expect(ev.status).toBe('matched_sent');

    const dedupRows = await db.select().from(dedupSends).where(and(
      eq(dedupSends.accountId, accountId),
      eq(dedupSends.fromIgUserId, USER_IG),
      eq(dedupSends.keywordId, keywordId)
    ));
    expect(dedupRows.length).toBe(1);
  });

  it('não libera evento que não está segurado', async () => {
    const id = await inserirDm('gentez', 'mid_nao_segurado');
    await processEvent(id);
    const [enviado] = await db.select().from(events).where(eq(events.id, id));
    expect(enviado.status).toBe('matched_sent');

    await expect(releaseEvent(id)).rejects.toThrow('evento não está segurado');
    expect(bossSend).not.toHaveBeenCalled();

    const [depois] = await db.select().from(events).where(eq(events.id, id));
    expect(depois.status).toBe('matched_sent');
    expect(depois.forceRequested).toBeNull();
  });
});
