import { createHmac, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getServerSession } from 'next-auth';
import { POST } from '@/app/api/webhook/meta/route';
import { createVisitorInvite, revokeToken, saveTestVisitors } from '@/app/(admin)/settings/actions';
import { releaseEvent } from '@/app/(admin)/events/actions';
import { accounts, db, dedupSends, events, keywords, moderatedMedia } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { processEvent } from '@/worker/handlers/process-event';
import { classifyIntent } from '@/lib/llm/classifier';
import { moderateComment } from '@/lib/llm/moderator';
import { postCommentOnMedia, sendDmToCommenter, sendDmToUser, setCommentHidden } from '@/lib/meta/client';

const queue = vi.hoisted(() => vi.fn());
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { role: 'admin' } })) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/queue/boss', () => ({ QUEUE_PROCESS_EVENT: 'test', getBoss: async () => ({ send: queue }) }));
vi.mock('@/lib/llm/classifier', () => ({ classifyIntent: vi.fn() }));
vi.mock('@/lib/llm/moderator', () => ({ moderateComment: vi.fn() }));
vi.mock('@/lib/meta/client', () => ({
  MetaError: class extends Error {},
  sendDmToUser: vi.fn(async () => ({ messageId: 'direct' })),
  sendDmToCommenter: vi.fn(async () => ({ messageId: 'private' })),
  postCommentOnMedia: vi.fn(), setCommentHidden: vi.fn()
}));

const owner = '100001';
const visitor = '9007199254740993';
const secret = randomBytes(32);
let accountId: string;
const read = () => db.select().from(events);
const message = (mid: string, id = visitor, text = 'guia', recipient = owner) =>
  ({ timestamp: Date.now(), sender: { id }, recipient: { id: recipient }, message: { mid, text } });
const comment = (id: string, sender = visitor) =>
  ({ field: 'comments', value: { id, media: { id: '101' }, text: 'guia', from: { id: sender, username: 'visitante' } } });
async function post(messaging: unknown[], changes: unknown[] = [], id = owner, time: number | null = Date.now()) {
  const body = JSON.stringify({ object: 'instagram', entry: [{ id, time: time ?? undefined, messaging, changes }] });
  const signature = 'sha256=' + createHmac('sha256', secret.toString('hex')).update(body).digest('hex');
  expect((await POST(new NextRequest('http://localhost/api/webhook/meta', {
    method: 'POST', body, headers: { 'x-hub-signature-256': signature }
  }))).status).toBe(200);
}
async function save(ids = visitor, replies = false, revision = 0) {
  const ok = await saveTestVisitors(accountId, { ids, replies, revision });
  // Os relógios dos eventos simulados têm resolução de milissegundos.
  if (ok) await new Promise(resolve => setTimeout(resolve, 3));
  return ok;
}

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv('MANOCHAT_MODE', 'test');
  vi.stubEnv('MASTER_KEY', randomBytes(32).toString('hex'));
  vi.stubEnv('META_APP_SECRET', secret.toString('hex'));
  await db.delete(accounts);
  const [a] = await db.insert(accounts).values({
    igUserId: owner, igUsername: 'exemplo', igAccessToken: encrypt('synthetic'),
    metaAppId: '100002', webhookVerifyToken: 'synthetic', testVisitorIds: []
  }).returning();
  accountId = a.id;
  await db.insert(keywords).values({ accountId, primaryTerm: 'guia', dmMessage: 'Resposta', replyText: 'Público' });
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await db.delete(accounts);
});

it('não guarda nem enfileira eventos fora da lista, inclusive em lote e com IDs quase iguais', async () => {
  await post([message('1')], [comment('2')]);
  expect(await read()).toHaveLength(0);
  expect(await save(visitor + '\n' + visitor)).toBe(true);
  await post([message('3', '9007199254740992'), message('4', owner), message('5', visitor, 'guia', '123'),
    { ...message('6'), recipient: undefined }, message('7')], [comment('8', '90'), comment('9')]);
  await post([message('10')], [], '123');
  expect((await read()).map(r => r.metaEventId).sort()).toEqual(['7', '9']);
  expect((await read()).every(r => r.status === 'test_received')).toBe(true);
  expect(queue).not.toHaveBeenCalled();
  expect(await save(visitor, true, 1)).toBe(true);
  await post([message('7')]);
  for (const row of await read()) await processEvent(row.id);
  expect(sendDmToUser).not.toHaveBeenCalled();
  expect(sendDmToCommenter).not.toHaveBeenCalled();
  expect(await db.select().from(dedupSends)).toHaveLength(0);
});

it('identifica por DM uma única vez e não autoriza nem grava o código', async () => {
  const code = await createVisitorInvite(accountId, 0);
  expect(code).toBeTruthy();
  await post([message('1', visitor, code + ' '), message('2', visitor, code, '123')], [comment('3')]);
  expect(await read()).toHaveLength(0);
  await Promise.all([post([message('4', visitor, code)]), post([message('5', visitor, code)])]);
  await post([message('6')]);
  expect(await read()).toMatchObject([{ status: 'test_identified', fromIgUserId: visitor, rawText: null, rawPayload: {} }]);
  expect(JSON.stringify(await db.select().from(accounts))).not.toContain(code);
  expect(queue).not.toHaveBeenCalled();
});

it('recusa código vencido, substituído ou cancelado ao mudar a política', async () => {
  const old = await createVisitorInvite(accountId, 0);
  const current = await createVisitorInvite(accountId, 0);
  await post([message('1', visitor, old)]);
  await db.update(accounts).set({ testInviteExpires: new Date(0) });
  await post([message('2', visitor, current)]);
  const next = await createVisitorInvite(accountId, 0);
  await save(visitor, true);
  await post([message('3', visitor, next)]);
  expect(await read()).toHaveLength(0);
  expect(queue).not.toHaveBeenCalled();
});

it('permite apenas DMs privadas para visitantes habilitados, sem moderação, IA ou comentário público', async () => {
  await save(visitor + '\n99', true);
  await db.insert(moderatedMedia).values({ accountId, mediaId: '101' });
  await post([message('1'), message('2', '90')], [comment('3', '99'), comment('4', '90')]);
  for (const row of await read()) await processEvent(row.id);
  expect(queue).toHaveBeenCalledTimes(2);
  expect(sendDmToUser).toHaveBeenCalledWith(visitor, 'Resposta', expect.any(String), owner, []);
  expect(sendDmToCommenter).toHaveBeenCalledWith('3', 'Resposta', expect.any(String), owner, []);
  expect(postCommentOnMedia).not.toHaveBeenCalled();
  expect(moderateComment).not.toHaveBeenCalled();
  expect(setCommentHidden).not.toHaveBeenCalled();
  await db.update(keywords).set({ intentMode: 'ai' });
  await save('42', true, 1);
  await post([message('5', '42', 'Pode mandar o guia?')]);
  const row = (await read()).find(r => r.metaEventId === '5')!;
  await processEvent(row.id);
  expect(classifyIntent).not.toHaveBeenCalled();
  expect((await read()).find(r => r.id === row.id)?.status).toEqual('held');
});

it('revalida pendências e liberações manuais mesmo após retirar e recolocar o mesmo ID', async () => {
  await save(visitor, true);
  await db.update(keywords).set({ intentMode: 'review' });
  await post([message('1'), message('2')]);
  const [a, b] = await read();
  await processEvent(a.id);
  await releaseEvent(a.id);
  await save('', false, 1);
  await save(visitor, true, 2);
  await processEvent(a.id);
  await processEvent(b.id);
  expect((await read()).every(r => r.status === 'test_blocked' && !r.forceRequested)).toBe(true);
  expect(sendDmToUser).not.toHaveBeenCalled();
});

it('exige administrador, modo de teste, lista válida e revisão atual', async () => {
  vi.mocked(getServerSession).mockResolvedValueOnce(null);
  await expect(save()).rejects.toThrow('unauthorized');
  vi.mocked(getServerSession).mockResolvedValueOnce(null);
  await expect(createVisitorInvite(accountId, 0)).rejects.toThrow('unauthorized');
  for (const ids of ['@visitante', '4.5', '01', '1 2', '0', '9'.repeat(33), '1\n'.repeat(51), owner, '']) {
    expect(await save(ids, true)).toBe(false);
  }
  expect(await save()).toBe(true);
  expect(await save(visitor, true)).toBe(false);
  vi.stubEnv('MANOCHAT_MODE', 'live');
  expect(await save(visitor, true, 1)).toBe(false);
  await post([message('1')]);
  expect(await read()).toHaveLength(0);
});

it('fecha pedidos retidos e recusa a liberação de uma aba antiga ao trocar a lista', async () => {
  await save(visitor, true);
  await db.update(keywords).set({ intentMode: 'review' });
  await post([message('1')]);
  const [row] = await read();
  await processEvent(row.id);
  await save('', false, 1);
  await expect(releaseEvent(row.id)).rejects.toThrow();
  expect(await read()).toMatchObject([{ status: 'test_blocked' }]);
  expect(queue).toHaveBeenCalledTimes(1);
});

it('descarta ecos e exige o destinatário correto também em menções e respostas a stories', async () => {
  await save();
  const dm = message('1');
  const reply = { ...dm, message: { ...dm.message, mid: '2', reply_to: { story: { id: '1' } } } };
  const mention = { ...dm, message: { ...dm.message, mid: '3', attachments: [{ type: 'story_mention' }] } };
  await post([{ ...dm, message: { ...dm.message, is_echo: true } }, reply, mention,
    { ...reply, recipient: { id: '8' }, message: { ...reply.message, mid: '4' } },
    { ...mention, sender: { id: '8' }, message: { ...mention.message, mid: '5' } }]);
  expect((await read()).map(row => row.eventType).sort()).toEqual(['mention', 'story_reply']);
  expect(queue).not.toHaveBeenCalled();
});

it('processa uma notificação de teste apenas uma vez com dois jobs concorrentes', async () => {
  await save(visitor, true);
  await post([message('1')]);
  const [row] = await read();
  await Promise.all([processEvent(row.id), processEvent(row.id)]);
  expect(sendDmToUser).toHaveBeenCalledTimes(1);
  expect(await read()).toMatchObject([{ status: 'matched_sent' }]);
});

it('desconectar o teste interrompe a fila e exige nova permissão depois da reconexão', async () => {
  await save(visitor, true);
  await post([message('1')]);
  await revokeToken(accountId);
  expect(await save(visitor, true, 2)).toBe(false);
  expect(await createVisitorInvite(accountId, 2)).toBe('');
  expect(await db.select().from(accounts)).toMatchObject([{ isActive: false, testReplies: false }]);
  expect(await read()).toMatchObject([{ status: 'test_blocked' }]);
  await post([message('2')]);
  expect(await read()).toHaveLength(1);
  expect(sendDmToUser).not.toHaveBeenCalled();
});

it('não reaproveita notificações antigas, mesmo após nova autorização e limpeza do histórico', async () => {
  const old = Date.now() - 60_000;
  await post([{ ...message('1'), timestamp: old }], [comment('2')], owner, Math.floor(old / 1000));
  await save(visitor, true);
  await post([{ ...message('1'), timestamp: old }], [comment('2')], owner, Math.floor(old / 1000));
  await post([{ ...message('3'), timestamp: undefined }, { ...message('4'), timestamp: Date.now() + 3600000 }], [comment('5')], owner, null);
  expect(await read()).toHaveLength(0);
  expect(queue).not.toHaveBeenCalled();
  await save(visitor, false, 1);
  const observed = { ...message('6'), timestamp: Date.now() };
  await post([observed]);
  expect(await read()).toMatchObject([{ status: 'test_received' }]);
  await db.delete(events);
  await save(visitor, true, 2);
  await post([observed]);
  expect(await read()).toHaveLength(0);
  expect(queue).not.toHaveBeenCalled();
});

it('protege a regra durante o envio, mesmo que outra sessão tente apagá-la', async () => {
  await save(visitor, true);
  await post([message('1')]);
  const [row] = await read();
  let locked = false;
  vi.mocked(sendDmToUser).mockImplementationOnce(async () => {
    try {
      await db.transaction(async tx => {
        await tx.execute(sql`set local lock_timeout = '100ms'`);
        await tx.delete(keywords);
      });
    } catch (err) {
      locked = (err as { cause?: { code: string } }).cause?.code === '55P03';
    }
    return { messageId: 'sent' };
  });
  await processEvent(row.id);
  expect(locked).toBe(true);
  await db.delete(keywords);
  await processEvent(row.id);
  expect(sendDmToUser).toHaveBeenCalledTimes(1);
  expect(await read()).toMatchObject([{ status: 'matched_sent' }]);
});
