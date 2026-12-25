import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import crypto from 'node:crypto';
import { db, accounts, keywords, events, dedupSends, settings, igMedia, moderatedMedia, moderationActions } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { eq } from 'drizzle-orm';

vi.mock('@/lib/meta/client', () => ({
  sendDmToCommenter: vi.fn(async () => ({ messageId: 'mock_msg_1' })),
  sendDmToUser: vi.fn(async () => ({ messageId: 'mock_msg_2' })),
  postCommentOnMedia: vi.fn(async () => ({ commentId: 'mock_cmt_1' })),
  setCommentHidden: vi.fn(async () => undefined),
  MetaError: class extends Error { constructor(public code:number,public type:string,m:string,public httpStatus:number){super(m)} isTokenInvalid(){return false} isRateLimit(){return false} }
}));

vi.mock('@/lib/llm/moderator', () => ({ moderateComment: vi.fn(async () => 'manter') }));

import { processEvent } from '@/worker/handlers/process-event';
import { setCommentHidden, sendDmToCommenter } from '@/lib/meta/client';
import { moderateComment } from '@/lib/llm/moderator';

const ACCOUNT_IG = '1000001';
const MODERADO = 'media_moderado';
const LIVRE = 'media_livre';

let accountId: string;
let keywordId: string;

beforeAll(async () => {
  process.env.MASTER_KEY = crypto.randomBytes(32).toString('hex');
  await db.delete(moderationActions); await db.delete(moderatedMedia);
  await db.delete(dedupSends); await db.delete(events); await db.delete(settings);
  await db.delete(keywords); await db.delete(igMedia); await db.delete(accounts);

  const [acc] = await db.insert(accounts).values({
    igUserId: ACCOUNT_IG, igUsername: 'conta_exemplo',
    igAccessToken: encrypt('synthetic-value'), metaAppId: '1000002', webhookVerifyToken: 'v'
  }).returning();
  accountId = acc.id;

  const [keyword] = await db.insert(keywords).values({
    accountId, primaryTerm: 'cadernoazul', mediaId: null,
    dmMessage: 'LINK', isActive: true, fuzzyEnabled: false
  }).returning();
  keywordId = keyword.id;
  await db.insert(settings).values({ accountId, intentGuardEnabled: false });
  await db.insert(igMedia).values({
    id: MODERADO, accountId, permalink: 'https://www.instagram.com/reel/DemoPost101/',
    shortcode: 'DemoPost101', mediaType: 'VIDEO', caption: 'Publicação de exemplo para testes locais'
  });
});

beforeEach(async () => {
  await db.delete(moderationActions);
  await db.delete(moderatedMedia);
  await db.delete(dedupSends);
  await db.delete(events);
  vi.mocked(setCommentHidden).mockReset().mockResolvedValue(undefined);
  vi.mocked(sendDmToCommenter).mockClear();
  vi.mocked(moderateComment).mockReset().mockResolvedValue('manter');
});

async function comentario(mediaId: string, texto: string, commentId: string, fromUser = '11223344', rawPayload: unknown = {}) {
  const [ev] = await db.insert(events).values({
    accountId, eventType: 'comment', status: 'pending',
    fromIgUserId: fromUser, metaObjectId: mediaId, metaEventId: commentId,
    fromUsername: 'fulano', rawText: texto, rawPayload, receivedAt: new Date()
  }).returning();
  await processEvent(ev.id);
  const [row] = await db.select().from(events).where(eq(events.id, ev.id));
  return row;
}

describe('post sem moderação ligada', () => {
  it('não chama o modelo nem a API de ocultar', async () => {
    const ev = await comentario(LIVRE, 'cadernoazul', 'c_livre');
    expect(vi.mocked(moderateComment)).not.toHaveBeenCalled();
    expect(vi.mocked(setCommentHidden)).not.toHaveBeenCalled();
    expect(ev.status).toBe('matched_sent');
  });
});

describe('post com moderação ligada', () => {
  beforeEach(async () => {
    await db.insert(moderatedMedia).values({ mediaId: MODERADO, accountId, enabled: true });
  });

  it('veredito ocultar esconde o comentário, encerra o evento e NÃO manda link', async () => {
    vi.mocked(moderateComment).mockResolvedValue('ocultar');
    const ev = await comentario(MODERADO, 'cadernoazul seu lixo', 'c_ofensivo');

    expect(vi.mocked(setCommentHidden)).toHaveBeenCalledWith('c_ofensivo', true, 'synthetic-value');
    expect(vi.mocked(sendDmToCommenter)).not.toHaveBeenCalled();
    expect(ev.status).toBe('moderated');
    expect(ev.forceRequested).toBeNull();
    expect(ev.processedAt).toBeInstanceOf(Date);

    const [acao] = await db.select().from(moderationActions);
    expect(acao.verdict).toBe('ocultado');
    expect(acao.hiddenAt).toBeInstanceOf(Date);
    expect(acao.commentId).toBe('c_ofensivo');
    expect(acao.mediaId).toBe(MODERADO);
    expect(acao.commentText).toBe('cadernoazul seu lixo');
    expect(acao.fromUsername).toBe('fulano');
  });

  it('veredito manter registra a decisão e segue o fluxo normal de envio', async () => {
    vi.mocked(moderateComment).mockResolvedValue('manter');
    const ev = await comentario(MODERADO, 'cadernoazul por favor', 'c_ok');

    expect(vi.mocked(setCommentHidden)).not.toHaveBeenCalled();
    expect(vi.mocked(sendDmToCommenter)).toHaveBeenCalled();
    expect(ev.status).toBe('matched_sent');

    const [acao] = await db.select().from(moderationActions);
    expect(acao.verdict).toBe('mantido');
    expect(acao.hiddenAt).toBeNull();
  });

  it('credita o hide à IA em hidden_by', async () => {
    vi.mocked(moderateComment).mockResolvedValue('ocultar');
    await comentario(MODERADO, 'cadernoazul seu lixo', 'c_credito');

    const [acao] = await db.select().from(moderationActions);
    expect(acao.hiddenBy).toBe('ia');
  });

  it('mantido não credita hide a ninguém', async () => {
    await comentario(MODERADO, 'cadernoazul por favor', 'c_sem_credito');

    const [acao] = await db.select().from(moderationActions);
    expect(acao.hiddenBy).toBeNull();
  });

  it('leva a legenda e o tipo da publicação para o moderador julgar o alvo', async () => {
    await comentario(MODERADO, 'nah', 'c_ctx');

    expect(vi.mocked(moderateComment)).toHaveBeenCalledWith(expect.objectContaining({
      text: 'nah',
      caption: 'Publicação de exemplo para testes locais',
      mediaType: 'VIDEO'
    }));
  });

  it('comentário com parent_id chega ao moderador marcado como resposta', async () => {
    await comentario(MODERADO, 'nah', 'c_resposta', '11223344', {
      field: 'comments', value: { id: 'c_resposta', text: 'nah', parent_id: 'c_pai' }
    });

    expect(vi.mocked(moderateComment)).toHaveBeenCalledWith(expect.objectContaining({ isReply: true }));
  });

  it('comentário sem parent_id chega como primeiro nível', async () => {
    await comentario(MODERADO, 'nah', 'c_topo', '11223344', {
      field: 'comments', value: { id: 'c_topo', text: 'nah' }
    });

    expect(vi.mocked(moderateComment)).toHaveBeenCalledWith(expect.objectContaining({ isReply: false }));
  });

  it('publicação fora do ig_media e payload vazio não quebram o moderador', async () => {
    await db.insert(moderatedMedia).values({ mediaId: 'media_sem_sync', accountId, enabled: true });
    const ev = await comentario('media_sem_sync', 'cadernoazul', 'c_sem_media');

    expect(vi.mocked(moderateComment)).toHaveBeenCalledWith(expect.objectContaining({
      caption: null, mediaType: null, isReply: false
    }));
    expect(ev.status).toBe('matched_sent');
  });

  it('comentário sem keyword ainda é moderado - moderação não depende de match', async () => {
    vi.mocked(moderateComment).mockResolvedValue('ocultar');
    const ev = await comentario(MODERADO, 'que porcaria de vídeo', 'c_sem_kw');

    expect(vi.mocked(setCommentHidden)).toHaveBeenCalled();
    expect(ev.status).toBe('moderated');
  });

  it('falha da Graph API não solta o link - evento fica moderated com hidden_at nulo', async () => {
    vi.mocked(moderateComment).mockResolvedValue('ocultar');
    vi.mocked(setCommentHidden).mockRejectedValue(new Error('permissions error'));

    const ev = await comentario(MODERADO, 'cadernoazul seu lixo', 'c_falha');

    expect(vi.mocked(sendDmToCommenter)).not.toHaveBeenCalled();
    expect(ev.status).toBe('moderated');
    expect(ev.statusDetail).toContain('falha');

    const acoes = await db.select().from(moderationActions);
    expect(acoes).toHaveLength(1);
    expect(acoes[0].verdict).toBe('ocultado');
    expect(acoes[0].hiddenAt).toBeNull();
  });

  it('retry não re-decide: reaproveita o veredito já gravado em vez de perguntar ao modelo de novo', async () => {
    vi.mocked(moderateComment).mockResolvedValue('ocultar');
    const [ev] = await db.insert(events).values({
      accountId, eventType: 'comment', status: 'pending',
      fromIgUserId: '11223344', metaObjectId: MODERADO, metaEventId: 'c_retry',
      fromUsername: 'fulano', rawText: 'Uma conversa de exemplo sobre arte', rawPayload: {}, receivedAt: new Date()
    }).returning();

    await processEvent(ev.id);
    let [row] = await db.select().from(events).where(eq(events.id, ev.id));
    expect(row.status).toBe('moderated');
    expect(vi.mocked(setCommentHidden)).toHaveBeenCalledTimes(1);

    await db.update(events).set({ status: 'pending' }).where(eq(events.id, ev.id));
    vi.mocked(moderateComment).mockResolvedValue('manter');

    await processEvent(ev.id);
    [row] = await db.select().from(events).where(eq(events.id, ev.id));

    expect(vi.mocked(moderateComment)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(setCommentHidden)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendDmToCommenter)).not.toHaveBeenCalled();
    expect(row.status).toBe('moderated');

    const acoes = await db.select().from(moderationActions);
    expect(acoes).toHaveLength(1);
    expect(acoes[0].verdict).toBe('ocultado');
  });

  it('moderação desligada no post volta ao comportamento normal', async () => {
    await db.update(moderatedMedia).set({ enabled: false }).where(eq(moderatedMedia.mediaId, MODERADO));
    const ev = await comentario(MODERADO, 'cadernoazul', 'c_desligado');

    expect(vi.mocked(moderateComment)).not.toHaveBeenCalled();
    expect(ev.status).toBe('matched_sent');
  });

  it('DM nunca é moderada, mesmo com o meta_object_id batendo', async () => {
    await db.insert(moderatedMedia).values({ mediaId: ACCOUNT_IG, accountId, enabled: true })
      .onConflictDoUpdate({ target: [moderatedMedia.accountId, moderatedMedia.mediaId], set: { enabled: true } });

    const [ev] = await db.insert(events).values({
      accountId, eventType: 'dm', status: 'pending',
      fromIgUserId: '99999', metaObjectId: ACCOUNT_IG, metaEventId: 'dm_1',
      rawText: 'cadernoazul', rawPayload: {}, receivedAt: new Date()
    }).returning();
    await processEvent(ev.id);

    expect(vi.mocked(moderateComment)).not.toHaveBeenCalled();
    const [row] = await db.select().from(events).where(eq(events.id, ev.id));
    expect(row.status).toBe('matched_sent');
  });

  it('comentário do próprio dono nunca chega ao moderador', async () => {
    const ev = await comentario(MODERADO, 'cadernoazul', 'c_self', ACCOUNT_IG);
    expect(vi.mocked(moderateComment)).not.toHaveBeenCalled();
    expect(ev.status).toBe('self_ignored');
  });

  it('liberação manual (force) pula a moderação', async () => {
    vi.mocked(moderateComment).mockResolvedValue('ocultar');
    const [ev] = await db.insert(events).values({
      accountId, eventType: 'comment', status: 'pending',
      fromIgUserId: '55555', metaObjectId: MODERADO, metaEventId: 'c_forcado',
      rawText: 'cadernoazul', rawPayload: {}, receivedAt: new Date(), forceRequested: true, matchedKeywordId: keywordId
    }).returning();
    await processEvent(ev.id);

    expect(vi.mocked(moderateComment)).not.toHaveBeenCalled();
    const [row] = await db.select().from(events).where(eq(events.id, ev.id));
    expect(row.status).toBe('matched_sent');
  });
});
