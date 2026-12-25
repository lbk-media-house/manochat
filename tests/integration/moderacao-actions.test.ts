import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import crypto from 'node:crypto';
import { db, accounts, igMedia, moderatedMedia, moderationActions } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { eq } from 'drizzle-orm';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { email: 'admin@example.org' } })) }));
vi.mock('@/lib/meta/client', () => ({ setCommentHidden: vi.fn(async () => undefined) }));

import { enableModeration, setModerationEnabled, undoHide, hideNow } from '@/app/(admin)/moderation/actions';
import { findMediaByUrl } from '@/lib/ig/find-media';
import { setCommentHidden } from '@/lib/meta/client';

let accountId: string;

beforeAll(async () => {
  process.env.MASTER_KEY = crypto.randomBytes(32).toString('hex');
  await db.delete(moderationActions); await db.delete(moderatedMedia);
  await db.delete(igMedia); await db.delete(accounts);

  const [acc] = await db.insert(accounts).values({
    igUserId: '1000001', igUsername: 'conta_exemplo',
    igAccessToken: encrypt('synthetic-value'), metaAppId: '1000002', webhookVerifyToken: 'v'
  }).returning();
  accountId = acc.id;

  await db.insert(igMedia).values({
    id: '1000003', accountId,
    permalink: 'https://www.instagram.com/reel/DemoPost101/',
    shortcode: 'DemoPost101', mediaType: 'VIDEO', caption: 'Publicação de exemplo para testes locais'
  });
});

beforeEach(async () => {
  await db.delete(moderationActions);
  await db.delete(moderatedMedia);
  vi.mocked(setCommentHidden).mockReset().mockResolvedValue(undefined);
});

describe('findMediaByUrl', () => {
  it('resolve /p/ para um permalink guardado como /reel/ - o casamento é por shortcode', async () => {
    const m = await findMediaByUrl(accountId, 'https://www.instagram.com/p/DemoPost101/');
    expect(m?.id).toBe('1000003');
  });

  it('link desconhecido devolve null', async () => {
    expect(await findMediaByUrl(accountId, 'https://www.instagram.com/p/DemoPost103/')).toBeNull();
  });

  it('texto que não é link devolve null', async () => {
    expect(await findMediaByUrl(accountId, 'oi tudo bem')).toBeNull();
  });
});

describe('enableModeration', () => {
  it('liga a moderação da publicação colada', async () => {
    const res = await enableModeration(accountId, 'https://www.instagram.com/p/DemoPost101/');
    expect(res.ok).toBe(true);

    const [row] = await db.select().from(moderatedMedia);
    expect(row.mediaId).toBe('1000003');
    expect(row.enabled).toBe(true);
  });

  it('link que não resolve devolve erro visível, não silêncio', async () => {
    const res = await enableModeration(accountId, 'https://www.instagram.com/p/DemoPost103/');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain('publicação');
    expect(await db.select().from(moderatedMedia)).toHaveLength(0);
  });

  it('religar um post desligado reaproveita a linha em vez de estourar', async () => {
    await db.insert(moderatedMedia).values({ mediaId: '1000003', accountId, enabled: false });
    const res = await enableModeration(accountId, 'https://www.instagram.com/p/DemoPost101/');
    expect(res.ok).toBe(true);

    const rows = await db.select().from(moderatedMedia);
    expect(rows).toHaveLength(1);
    expect(rows[0].enabled).toBe(true);
  });
});

describe('setModerationEnabled', () => {
  it('desliga sem apagar a linha', async () => {
    await db.insert(moderatedMedia).values({ mediaId: '1000003', accountId });
    await setModerationEnabled(accountId, '1000003', false);
    const [row] = await db.select().from(moderatedMedia);
    expect(row.enabled).toBe(false);
  });
});

describe('hideNow', () => {
  const inserir = (v: Record<string, unknown>) => db.insert(moderationActions).values({
    accountId, mediaId: '1000003', ...v
  } as typeof moderationActions.$inferInsert).returning();

  it('oculta um comentário que a IA tinha mantido, sem reescrever o veredito dela', async () => {
    const [acao] = await inserir({ commentId: 'c_mantido', commentText: 'nah', verdict: 'mantido' });

    await hideNow(acao.id);

    expect(vi.mocked(setCommentHidden)).toHaveBeenCalledWith('c_mantido', true, expect.any(String));
    const [row] = await db.select().from(moderationActions).where(eq(moderationActions.id, acao.id));
    expect(row.verdict).toBe('mantido');
    expect(row.hiddenBy).toBe('humano');
    expect(row.hiddenAt).toBeInstanceOf(Date);
  });

  it('retry de um hide que a Graph API recusou credita a decisão à IA', async () => {
    const [acao] = await inserir({ commentId: 'c_falha', verdict: 'ocultado', hiddenAt: null });

    await hideNow(acao.id);

    const [row] = await db.select().from(moderationActions).where(eq(moderationActions.id, acao.id));
    expect(row.hiddenBy).toBe('ia');
    expect(row.hiddenAt).toBeInstanceOf(Date);
  });

  it('não carimba nada se a API recusar - a tela não pode dizer que ocultou', async () => {
    vi.mocked(setCommentHidden).mockRejectedValue(new Error('boom'));
    const [acao] = await inserir({ commentId: 'c_boom', verdict: 'mantido' });

    await expect(hideNow(acao.id)).rejects.toThrow();
    const [row] = await db.select().from(moderationActions).where(eq(moderationActions.id, acao.id));
    expect(row.hiddenAt).toBeNull();
    expect(row.hiddenBy).toBeNull();
  });

  it('recusa ocultar o que já está oculto', async () => {
    const [acao] = await inserir({ commentId: 'c_ja', verdict: 'ocultado', hiddenAt: new Date(), hiddenBy: 'ia' });

    await expect(hideNow(acao.id)).rejects.toThrow('já está oculto');
    expect(vi.mocked(setCommentHidden)).not.toHaveBeenCalled();
  });

  it('reocultar depois de reexibir limpa o undone_at', async () => {
    const [acao] = await inserir({
      commentId: 'c_vaievem', verdict: 'mantido',
      hiddenAt: new Date(), hiddenBy: 'humano', undoneAt: new Date()
    });

    await hideNow(acao.id);

    const [row] = await db.select().from(moderationActions).where(eq(moderationActions.id, acao.id));
    expect(row.undoneAt).toBeNull();
    expect(row.hiddenBy).toBe('humano');
  });
});

describe('undoHide', () => {
  it('reexibe um hide humano feito sobre um comentário que a IA manteve', async () => {
    const [acao] = await db.insert(moderationActions).values({
      accountId, mediaId: '1000003', commentId: 'c_hide_humano',
      verdict: 'mantido', hiddenAt: new Date(), hiddenBy: 'humano'
    }).returning();

    await undoHide(acao.id);

    expect(vi.mocked(setCommentHidden)).toHaveBeenCalledWith('c_hide_humano', false, expect.any(String));
    const [row] = await db.select().from(moderationActions).where(eq(moderationActions.id, acao.id));
    expect(row.undoneAt).toBeInstanceOf(Date);
    expect(row.verdict).toBe('mantido');
  });

  it('reexibe na API, carimba undone_at e mantém a linha no histórico', async () => {
    const [acao] = await db.insert(moderationActions).values({
      accountId, mediaId: '1000003', commentId: 'c_ocultado',
      commentText: 'texto', verdict: 'ocultado', hiddenAt: new Date()
    }).returning();

    await undoHide(acao.id);

    expect(vi.mocked(setCommentHidden)).toHaveBeenCalledWith('c_ocultado', false, expect.any(String));
    const [row] = await db.select().from(moderationActions).where(eq(moderationActions.id, acao.id));
    expect(row.undoneAt).toBeInstanceOf(Date);
    expect(row.verdict).toBe('ocultado');
    expect(row.hiddenAt).toBeInstanceOf(Date);
  });

  it('não carimba undone_at se a API falhar', async () => {
    vi.mocked(setCommentHidden).mockRejectedValue(new Error('boom'));
    const [acao] = await db.insert(moderationActions).values({
      accountId, mediaId: '1000003', commentId: 'c_x',
      verdict: 'ocultado', hiddenAt: new Date()
    }).returning();

    await expect(undoHide(acao.id)).rejects.toThrow();
    const [row] = await db.select().from(moderationActions).where(eq(moderationActions.id, acao.id));
    expect(row.undoneAt).toBeNull();
  });

  it('recusa reexibir uma ação mantida (nunca foi ocultada)', async () => {
    const [acao] = await db.insert(moderationActions).values({
      accountId, mediaId: '1000003', commentId: 'c_mantido',
      verdict: 'mantido'
    }).returning();

    await expect(undoHide(acao.id)).rejects.toThrow('não pode ser reexibida');
    expect(vi.mocked(setCommentHidden)).not.toHaveBeenCalled();
  });

  it('recusa reexibir uma ação ocultada que falhou na Graph API (hidden_at nulo)', async () => {
    const [acao] = await db.insert(moderationActions).values({
      accountId, mediaId: '1000003', commentId: 'c_falha',
      verdict: 'ocultado', hiddenAt: null
    }).returning();

    await expect(undoHide(acao.id)).rejects.toThrow('não pode ser reexibida');
    expect(vi.mocked(setCommentHidden)).not.toHaveBeenCalled();
  });

  it('recusa reexibir uma ação já reexibida antes', async () => {
    const [acao] = await db.insert(moderationActions).values({
      accountId, mediaId: '1000003', commentId: 'c_ja_reexibido',
      verdict: 'ocultado', hiddenAt: new Date(), undoneAt: new Date()
    }).returning();

    await expect(undoHide(acao.id)).rejects.toThrow('não pode ser reexibida');
    expect(vi.mocked(setCommentHidden)).not.toHaveBeenCalled();
  });
});
