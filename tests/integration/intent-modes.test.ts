import crypto from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, ne } from 'drizzle-orm';
import { db, accounts, keywords, settings, events, dedupSends } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { processEvent } from '@/worker/handlers/process-event';
import { classifyIntent } from '@/lib/llm/classifier';
import { postCommentOnMedia, sendDmToCommenter } from '@/lib/meta/client';
import { releaseEvent } from '@/app/(admin)/events/actions';
import { updateSettings } from '@/app/(admin)/settings/actions';
import { updateKeyword } from '@/app/(admin)/keywords/actions';
import { getServerSession } from 'next-auth';

vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { email: 'admin@example.invalid', role: 'admin' } })) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/queue/boss', () => ({ QUEUE_PROCESS_EVENT: 'test', getBoss: async () => ({ send: vi.fn() }) }));
vi.mock('@/lib/llm/classifier', () => ({ classifyIntent: vi.fn() }));
vi.mock('@/lib/meta/client', () => ({
  sendDmToCommenter: vi.fn(async () => ({ messageId: 'synthetic' })),
  postCommentOnMedia: vi.fn(async () => ({ commentId: 'synthetic' }))
}));

let accountId: string;
let ruleId: string;
const rule = { primaryTerm: 'guia', variations: ['guia hoje', 'guide'], isActive: true, fuzzyEnabled: true,
  dmMessage: 'Resposta de teste', replyText: 'Resposta pública de teste', mediaId: null };
const prefs = { globalUserCooldownH: null, defaultReplyText: null, conversationWindowH: 24, intentMode: 'exact', reviewPhrases: '' };

beforeAll(async () => {
  process.env.MASTER_KEY = crypto.randomBytes(32).toString('hex');
  await db.delete(accounts);
  const [account] = await db.insert(accounts).values({
    igUserId: '100001', igUsername: 'exemplo', igAccessToken: encrypt('synthetic-value'),
    metaAppId: '100002', webhookVerifyToken: 'synthetic'
  }).returning();
  accountId = account.id;
  const [kw] = await db.insert(keywords).values({ ...rule, accountId }).returning();
  ruleId = kw.id;
});

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(classifyIntent).mockResolvedValue('pedido');
  await db.delete(events);
  await db.delete(dedupSends);
  await db.delete(settings);
  await db.delete(keywords).where(ne(keywords.id, ruleId));
  await db.insert(settings).values({ accountId });
  await db.update(keywords).set({ intentMode: null }).where(eq(keywords.id, ruleId));
});

async function comment(text: string, user: string = crypto.randomUUID()) {
  const [event] = await db.insert(events).values({ accountId, eventType: 'comment', metaEventId: crypto.randomUUID(),
    metaObjectId: 'test', fromIgUserId: user, rawText: text, rawPayload: {}, status: 'pending' }).returning();
  await processEvent(event.id);
  const [row] = await db.select().from(events).where(eq(events.id, event.id));
  return row;
}

describe('intenção por conta e regra', () => {
  it.each(['Esse guia tem um erro no capítulo dois.', 'O guia não abriu ontem, mas resolvi.', 'Como você fez o design do guia?',
    'Não quero o guia', 'No quiero el guide', 'guide is a common word', 'guias', 'guio'])('retém %s por padrão', async text => {
    expect((await comment(text)).status).toBe('held');
    expect(classifyIntent).not.toHaveBeenCalled();
    expect(sendDmToCommenter).not.toHaveBeenCalled();
    expect(postCommentOnMedia).not.toHaveBeenCalled();
    expect(await db.select().from(dedupSends)).toHaveLength(0);
  });

  it.each(['exact', 'ai'])('retém símbolos extras em %s sem autorizar a IA', async intentMode => {
    await updateSettings(accountId, { ...prefs, intentMode });
    for (const text of ['Guia 👎', '🚫 Guia', 'Guide 💬']) expect((await comment(text)).status).toBe('held');
    expect(classifyIntent).not.toHaveBeenCalled();
    expect(sendDmToCommenter).not.toHaveBeenCalled();
    expect(postCommentOnMedia).not.toHaveBeenCalled();
  });

  it('uma regra ampla não captura a mensagem de uma regra mais específica', async () => {
    await updateKeyword(ruleId, { ...rule, intentMode: 'any' });
    const [specific] = await db.insert(keywords).values({
      ...rule, accountId, primaryTerm: 'guia premium', variations: ['gula'], intentMode: 'review'
    }).returning();
    for (const text of ['guia premium', 'o guia premium', 'gula']) {
      expect(await comment(text)).toMatchObject({ status: 'held', matchedKeywordId: specific.id });
    }
    expect(sendDmToCommenter).not.toHaveBeenCalled();
  });

  it.each(['desativada', 'excluída', 'movida', 'renomeada'])('não substitui a regra %s ao liberar um evento', async change => {
    await updateKeyword(ruleId, { ...rule, intentMode: 'any' });
    const [specific] = await db.insert(keywords).values({
      ...rule, accountId, primaryTerm: 'guia', mediaId: 'test', intentMode: 'review'
    }).returning();
    const event = await comment('guia hoje');
    expect(event).toMatchObject({ status: 'held', matchedKeywordId: specific.id });
    await releaseEvent(event.id);
    const original = eq(keywords.id, specific.id);
    if (change === 'excluída') await db.delete(keywords).where(original);
    if (change === 'desativada') await db.update(keywords).set({ isActive: false }).where(original);
    if (change === 'movida') await db.update(keywords).set({ mediaId: 'other' }).where(original);
    if (change === 'renomeada') await db.update(keywords).set({ primaryTerm: 'outro', variations: [] }).where(original);
    await processEvent(event.id);
    const [row] = await db.select().from(events).where(eq(events.id, event.id));
    expect(row).toMatchObject({ status: 'no_match', forceRequested: null });
    expect(sendDmToCommenter).not.toHaveBeenCalled();
    expect(postCommentOnMedia).not.toHaveBeenCalled();
  });

  it('aceita termos e variações inteiras, inclusive frases, sem IA', async () => {
    for (const text of ['Guia!', 'GUIDE', 'Guia hoje']) expect((await comment(text)).status).toBe('matched_sent');
    expect(classifyIntent).not.toHaveBeenCalled();
    expect(sendDmToCommenter).toHaveBeenCalledTimes(3);
  });

  it('a regra pode escolher IA e voltar à política da conta sem reiniciar', async () => {
    await updateSettings(accountId, { ...prefs, intentMode: 'review' });
    expect((await comment('guia')).decisionReason).toBe('revisao_manual');
    await updateKeyword(ruleId, { ...rule, intentMode: 'ai' });
    expect((await comment('Pode mandar o guia?')).decisionReason).toBe('classificador_pedido');
    vi.mocked(classifyIntent).mockResolvedValueOnce('conversa');
    expect((await comment('Já tenho o guia')).status).toBe('held');
    await updateKeyword(ruleId, { ...rule, intentMode: null });
    expect((await comment('guia')).status).toBe('held');
    expect(classifyIntent).toHaveBeenCalledTimes(2);
    expect(sendDmToCommenter).toHaveBeenCalledTimes(1);
  });

  it('as expressões personalizadas têm prioridade mesmo no modo de qualquer correspondência', async () => {
    await updateSettings(accountId, { ...prefs, intentMode: 'ai', reviewPhrases: ' Não quero \r\n\nSTOP\ndéjà reçu' });
    expect((await comment('NÃO QUERO o guia')).decisionReason).toBe('expressao_revisao');
    await updateKeyword(ruleId, { ...rule, intentMode: 'any' });
    expect((await comment('Stop! Guide')).status).toBe('held');
    expect((await comment('Guide déjà reçu')).status).toBe('held');
    expect((await comment('Quero o guia')).status).toBe('matched_sent');
    expect(classifyIntent).not.toHaveBeenCalled();
    expect(sendDmToCommenter).toHaveBeenCalledTimes(1);
  });

  it('usa a variação que a pessoa escreveu ao avaliar o pedido', async () => {
    await updateSettings(accountId, { ...prefs, intentMode: 'ai' });
    const text = 'Please send the guide';
    await comment(text);
    expect(classifyIntent).toHaveBeenCalledWith({ text, keyword: 'guide', channel: 'comment' });
  });

  it('a deduplicação continua valendo em qualquer correspondência', async () => {
    await updateSettings(accountId, { ...prefs, intentMode: 'any' });
    await comment('Já vi esse guia', '123');
    await comment('guia', '123');
    expect(sendDmToCommenter).toHaveBeenCalledTimes(1);
    expect(postCommentOnMedia).toHaveBeenCalledTimes(1);
  });

  it('recusa dados inválidos sem tornar a política mais permissiva', async () => {
    await updateSettings(accountId, { ...prefs, intentMode: 'review' });
    for (const invalid of [{ intentMode: 'desconhecido' }, { reviewPhrases: '!!!' },
      { reviewPhrases: 'x'.repeat(121) }, { reviewPhrases: 'x\n'.repeat(51) }]) {
      await expect(updateSettings(accountId, { ...prefs, ...invalid })).rejects.toThrow();
    }
    await expect(updateKeyword(ruleId, { ...rule, intentMode: 'desconhecido' })).rejects.toThrow();
    expect((await comment('guia')).status).toBe('held');
  });

  it('exige sessão para alterar as políticas', async () => {
    vi.mocked(getServerSession).mockResolvedValueOnce(null);
    await expect(updateSettings(accountId, { ...prefs, intentMode: 'any' })).rejects.toThrow('unauthorized');
    vi.mocked(getServerSession).mockResolvedValueOnce(null);
    await expect(updateKeyword(ruleId, { ...rule, intentMode: 'any' })).rejects.toThrow('unauthorized');
  });
});
