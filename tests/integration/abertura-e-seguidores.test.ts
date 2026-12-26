import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { accounts, db, dedupSends, events, keywords, links, linkSends, settings } from '@/lib/db';
import { hasActiveHumanThread } from '@/lib/intent/signals';
import { encrypt } from '@/lib/crypto';

const { queue } = vi.hoisted(() => ({ queue: vi.fn() }));
vi.mock('@/lib/queue/boss', () => ({ getBoss: async () => ({ send: queue }), QUEUE_PROCESS_EVENT: 'process-event', QUEUE_SECOND_MESSAGE: 'second-message' }));

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'admin@example.org' } }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { updateKeyword } from '@/app/(admin)/keywords/actions';
import { simulateTap } from '@/app/(admin)/events/actions';
import { POST as saveByApi } from '@/app/api/keywords/route';
import { POST } from '@/app/api/webhook/meta/route';
import { processEvent } from '@/worker/handlers/process-event';
import { sendSecondMessage } from '@/worker/handlers/second-message';
import { prune, readRetention } from '@/worker/retention';
import { funnel, ruleResults } from '@/lib/results';
import { readHealth } from '@/lib/health';

type Sent = { recipient: { id?: string; comment_id?: string }; message: { text?: string; attachment?: { payload: { text: string; buttons: { type: string; title: string; payload?: string; url?: string }[] } } } };
let sent: Sent[];
let publicReplies: string[];
let follows: boolean | 'consent';
let refuse: { code: number; message: string } | null;
let account: string;
let rule: string;

const meta = vi.fn(async (input: URL | string, init?: RequestInit) => {
  const url = new URL(input);
  if (url.pathname.endsWith('/messages')) {
    if (refuse) return Response.json({ error: refuse }, { status: 400 });
    sent.push(JSON.parse(String(init!.body)));
    return Response.json({ message_id: 'm' + sent.length });
  }
  if (init?.method === 'POST') { publicReplies.push(url.searchParams.get('message')!); return Response.json({ id: 'c' }); }
  if (url.searchParams.get('fields') === 'is_user_follow_business') {
    return follows === 'consent' ? Response.json({ error: { code: 230, message: 'User consent is required' } }, { status: 400 }) : Response.json({ is_user_follow_business: follows });
  }
  return Response.json({ username: 'pessoa.exemplo' });
});

const texts = () => sent.map(({ recipient, message }) => [recipient.comment_id ? 'comentário' : 'dm', message.text ?? message.attachment!.payload.text]);
const button = (at = -1) => sent.at(at)!.message.attachment!.payload.buttons[0];
const setRule = (values: Partial<typeof keywords.$inferInsert>) => db.update(keywords).set(values).where(eq(keywords.id, rule));
const opening = { openingMessage: 'Oi, {username}! Toque para receber.', openingButton: 'Quero receber' };
const gate = { followMessage: 'Siga a conta, {username}.', followButton: 'Já sigo' };
async function ask(over: Partial<typeof events.$inferInsert> = {}) {
  const [{ id }] = await db.insert(events).values({ accountId: account, eventType: 'comment', status: 'pending', metaEventId: randomUUID(), metaObjectId: '11',
    fromIgUserId: '42', fromUsername: 'pessoa.exemplo', rawText: 'guia', rawPayload: {}, ...over }).returning();
  await processEvent(id);
  return id;
}
const read = async (id: string) => (await db.select().from(events).where(eq(events.id, id)))[0];
async function tap(payload = button().payload!, sender = '42', recipient = '101') {
  const body = JSON.stringify({ object: 'instagram', entry: [{ id: recipient, time: 1, messaging: [{ sender: { id: sender }, recipient: { id: recipient }, timestamp: 1, postback: { mid: randomUUID(), title: 'x', payload } }] }] });
  const response = await POST(new NextRequest('http://localhost/api/webhook/meta', { method: 'POST', body, headers: { 'x-hub-signature-256': 'sha256=' + createHmac('sha256', 'segredo').update(body).digest('hex') } }));
  expect(response.status).toBe(200);
  const ids = queue.mock.calls.filter(call => call[0] === 'process-event' && !call[2]).map(call => call[1].eventId as string);
  queue.mockClear();
  for (const id of ids) await processEvent(id);
  return ids.length;
}

beforeEach(async () => {
  vi.stubEnv('MASTER_KEY', randomBytes(32).toString('hex'));
  vi.stubEnv('MANOCHAT_MODE', 'live');
  vi.stubEnv('META_APP_SECRET', 'segredo');
  vi.stubEnv('NEXTAUTH_URL', 'https://painel.example.org');
  vi.stubGlobal('fetch', meta);
  queue.mockReset();
  sent = []; publicReplies = []; follows = false; refuse = null;
  await db.delete(accounts);
  [{ id: account }] = await db.insert(accounts).values({ igUserId: '101', igUsername: 'conta_um', igAccessToken: encrypt('token'), metaAppId: '1', webhookVerifyToken: 'v' }).returning();
  [{ id: rule }] = await db.insert(keywords).values({ accountId: account, primaryTerm: 'guia', dmMessage: 'Aqui está, {username}.', replyText: 'Te mandei na DM' }).returning();
});
afterEach(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); await db.delete(accounts); await db.delete(linkSends); });

it('sem etapas, a resposta continua direta', async () => {
  const id = await ask();
  expect(texts()).toEqual([['comentário', 'Aqui está, pessoa.exemplo.']]);
  expect(await read(id)).toMatchObject({ status: 'matched_sent', step: null });
  expect(queue).not.toHaveBeenCalled();
});

it('abre com um botão e entrega depois do toque, uma única vez', async () => {
  await setRule(opening);
  await db.insert(links).values({ accountId: account, keywordId: rule, position: 0, title: 'Abrir', url: 'https://example.org' });
  const id = await ask();
  expect(texts()).toEqual([['comentário', 'Oi, pessoa.exemplo! Toque para receber.']]);
  expect(button()).toMatchObject({ type: 'postback', title: 'Quero receber' });
  expect(publicReplies).toEqual(['Te mandei na DM']);
  expect(await read(id)).toMatchObject({ status: 'awaiting_tap', step: 'opening', matchedKeywordId: rule, dmSentAt: null });
  const payload = button().payload!;
  expect(await tap(payload)).toBe(1);
  expect(texts()[1]).toEqual(['dm', 'Aqui está, pessoa.exemplo.']);
  expect(sent[1].recipient).toEqual({ id: '42' });
  expect(button()).toMatchObject({ type: 'web_url' });
  expect(await read(id)).toMatchObject({ status: 'matched_sent', decisionReason: 'intencao_clara' });
  expect((await db.select().from(keywords))[0].timesSent).toBe(1);
  expect(await tap(payload)).toBe(0);
  expect([sent.length, publicReplies.length]).toEqual([2, 1]);
});

it('só aceita o toque de quem recebeu, na conta que enviou', async () => {
  await setRule(opening);
  const id = await ask();
  const payload = button().payload!;
  await db.insert(accounts).values({ igUserId: '202', igUsername: 'conta_dois', igAccessToken: encrypt('outro'), metaAppId: '1', webhookVerifyToken: 'v' });
  expect(await tap(payload, '43')).toBe(0);
  expect(await tap(payload, '42', '202')).toBe(0);
  for (const other of ['', 'manochat:', `manochat:${randomUUID()}:opening`, 'manochat:' + id, `manochat:${id}:outra`, payload + "' or 1=1", 'GET_STARTED', id]) expect(await tap(other)).toBe(0);
  expect((await read(id)).status).toBe('awaiting_tap');
  expect(sent).toHaveLength(1);
});

it('repetir o comentário não repete a abertura', async () => {
  await setRule(opening);
  await db.update(keywords).set({ intentMode: 'any' });
  await ask();
  const again = await ask();
  expect((await read(again)).status).toBe('deduped');
  expect(sent).toHaveLength(1);
});

it('a abertura vale só para comentários', async () => {
  await setRule(opening);
  await ask({ eventType: 'dm', metaObjectId: '101' });
  expect(texts()).toEqual([['dm', 'Aqui está, pessoa.exemplo.']]);
});

it('quem não segue recebe o pedido, e quem já segue recebe direto', async () => {
  await setRule(gate);
  follows = true;
  await ask();
  expect(texts()).toEqual([['comentário', 'Aqui está, pessoa.exemplo.']]);
  follows = 'consent';
  const id = await ask({ fromIgUserId: '43' });
  expect(texts()[1]).toEqual(['comentário', 'Siga a conta, pessoa.exemplo.']);
  expect(button()).toMatchObject({ type: 'postback', title: 'Já sigo' });
  expect((await read(id)).step).toBe('follow');
  follows = true;
  await tap(undefined, '43');
  expect(texts()[2]).toEqual(['dm', 'Aqui está, pessoa.exemplo.']);
});

it('confere de novo antes de insistir com quem acabou de seguir', async () => {
  await setRule({ ...opening, ...gate });
  const id = await ask();
  await tap();
  expect(texts().map(([, text]) => text)).toEqual(['Oi, pessoa.exemplo! Toque para receber.', 'Siga a conta, pessoa.exemplo.']);
  await tap();
  expect(sent).toHaveLength(2);
  expect((await read(id)).status).toBe('pending');
  // O segundo toque ficou à espera de uma nova conferência.
  await processEvent(id);
  expect(queue).toHaveBeenLastCalledWith('process-event', { eventId: id }, { startAfter: 20 });
  await db.update(events).set({ tappedAt: new Date(Date.now() - 20_000) });
  await processEvent(id);
  expect(texts()[2]).toEqual(['dm', 'Siga a conta, pessoa.exemplo.']);
  expect(await read(id)).toMatchObject({ status: 'awaiting_tap', tappedAt: null });
  follows = true;
  await tap();
  expect(texts()[3]).toEqual(['dm', 'Aqui está, pessoa.exemplo.']);
  expect(publicReplies).toHaveLength(1);
});

it('sem resposta da Meta sobre seguidores, o toque libera a mensagem', async () => {
  await setRule(gate);
  follows = 'consent';
  await ask();
  await tap();
  expect(texts()[1]).toEqual(['dm', 'Aqui está, pessoa.exemplo.']);

  // Com o convite ligado, o pedido ainda aparece uma vez.
  sent = [];
  await setRule(opening);
  await ask({ fromIgUserId: '43' });
  await tap(undefined, '43');
  await tap(undefined, '43');
  expect(texts().map(([, text]) => text)).toEqual(['Oi, pessoa.exemplo! Toque para receber.', 'Siga a conta, pessoa.exemplo.', 'Aqui está, pessoa.exemplo.']);
});

it('responder por escrito vale como toque', async () => {
  await setRule(opening);
  const id = await ask();
  for (const [text, status] of [['bom dia', 'no_match'], ['quero receber!', 'step_answered']] as const) {
    const dm = await ask({ eventType: 'dm', metaObjectId: '101', rawText: text });
    expect([text, (await read(dm)).status]).toEqual([text, status]);
  }
  expect(queue).toHaveBeenCalledWith('process-event', { eventId: id });
  // Quem escreve duas vezes seguidas não recebe duas vezes.
  await db.update(keywords).set({ intentMode: 'any' });
  expect((await read(await ask({ eventType: 'dm', metaObjectId: '101', rawText: 'guia' }))).status).toBe('step_answered');
  await processEvent(id);
  expect(texts().slice(1)).toEqual([['dm', 'Aqui está, pessoa.exemplo.']]);
  expect((await ruleResults(rule, 7)).total).toMatchObject({ matched: 1, sent: 1, repeated: 0 });
});

it('uma recusa ou reclamação não vale como toque', async () => {
  await db.insert(settings).values({ accountId: account, reviewPhrases: ['não quero', 'cancelar'] });
  await setRule(opening);
  const id = await ask();
  for (const [text, status, reason] of [
    ['não quero receber mais mensagens de vocês, parem', 'no_match', null], ['bom dia, quero cancelar a compra', 'no_match', null],
    ['comprei o guia ontem e não abre, quero falar com alguém', 'held', 'ambiguo'], ['não quero o guia', 'held', 'expressao_revisao'], ['guia 👎', 'held', 'ambiguo']
  ] as const) expect(await read(await ask({ eventType: 'dm', metaObjectId: '101', rawText: text })), text).toMatchObject({ status, decisionReason: reason });
  // A expressão escolhida para revisão vale até contra o próprio botão.
  await setRule({ openingButton: 'Cancelar' });
  expect((await read(await ask({ eventType: 'dm', metaObjectId: '101', rawText: 'cancelar' }))).status).toBe('no_match');
  expect((await read(id)).status).toBe('awaiting_tap');
  expect(sent).toHaveLength(1);
});

it('escrever libera o convite certo e ignora o de uma regra desligada', async () => {
  await setRule(opening);
  const first = await ask();
  const [other] = await db.insert(keywords).values({ accountId: account, primaryTerm: 'planilha', dmMessage: 'Planilha', ...opening }).returning();
  const second = await ask({ rawText: 'planilha' });
  await ask({ eventType: 'dm', metaObjectId: '101', rawText: 'guia' });
  expect([(await read(first)).status, (await read(second)).status]).toEqual(['pending', 'awaiting_tap']);
  await db.update(keywords).set({ isActive: false }).where(eq(keywords.id, other.id));
  await db.insert(keywords).values({ accountId: account, primaryTerm: 'tabela', variations: ['planilha'], dmMessage: 'Planilha nova' });
  await ask({ eventType: 'dm', metaObjectId: '101', rawText: 'planilha' });
  expect(texts().at(-1)).toEqual(['dm', 'Planilha nova']);
  expect((await read(second)).status).toBe('awaiting_tap');
});

it('quem recebeu só o convite pode pedir em outra publicação', async () => {
  await setRule(opening);
  await ask();
  expect((await read(await ask({ metaObjectId: '12' }))).status).toBe('awaiting_tap');
  await tap();
  expect(texts().at(-1)).toEqual(['dm', 'Aqui está, pessoa.exemplo.']);
  expect(await read(await ask({ metaObjectId: '13' }))).toMatchObject({ status: 'held', decisionReason: 'ja_recebeu' });
});

it('o botão do convite não responde ao pedido para seguir', async () => {
  await setRule({ ...opening, ...gate });
  follows = 'consent';
  const id = await ask();
  const invite = button().payload!;
  await tap(invite);
  expect(await tap(invite)).toBe(0);
  expect(await read(id)).toMatchObject({ status: 'awaiting_tap', step: 'follow' });
  // O pedido chegou sem confirmação da Meta, e o evento ainda aponta para o convite.
  await db.update(events).set({ status: 'matched_failed', step: 'opening' });
  expect(await tap()).toBe(1);
  expect(texts().at(-1)).toEqual(['dm', 'Aqui está, pessoa.exemplo.']);
});

it('depois de uma pausa da Meta, tocar ou escrever tenta de novo', async () => {
  await setRule(opening);
  const id = await ask();
  refuse = { code: 613, message: 'limite' };
  await expect(tap()).rejects.toThrow();
  expect((await read(id)).status).toBe('rate_limited');
  queue.mockClear();
  refuse = null;
  await ask({ eventType: 'dm', metaObjectId: '101', rawText: 'guia' });
  expect(queue).toHaveBeenCalledWith('process-event', { eventId: id });
  await db.update(events).set({ status: 'rate_limited' }).where(eq(events.id, id));
  await tap();
  expect(texts().slice(1)).toEqual([['dm', 'Aqui está, pessoa.exemplo.']]);
});

it('agenda a segunda mensagem para quem abriu a conversa e envia uma vez', async () => {
  await setRule({ ...opening, secondMessage: 'Conseguiu abrir, {username}?', secondDelayMin: 30 });
  const id = await ask();
  expect(queue).not.toHaveBeenCalled();
  const payload = button().payload!;
  queue.mockClear();
  await db.update(events).set({ status: 'pending', tappedAt: new Date() }).where(eq(events.id, id));
  await processEvent(id);
  expect(payload).toContain(id);
  expect(queue).toHaveBeenCalledWith('second-message', { eventId: id }, { startAfter: 1800 });
  await Promise.all([sendSecondMessage(id), sendSecondMessage(id)]);
  expect(texts().slice(2)).toEqual([['dm', 'Conseguiu abrir, pessoa.exemplo?']]);
  expect((await read(id)).secondSentAt).not.toBeNull();
});

it('não agenda a segunda mensagem sem interação nem a envia com a regra parada', async () => {
  await setRule({ secondMessage: 'Oi de novo' });
  await ask();
  expect(queue).not.toHaveBeenCalled();
  const id = await ask({ eventType: 'dm', metaObjectId: '101', fromIgUserId: '43' });
  expect(queue).toHaveBeenCalledWith('second-message', { eventId: id }, { startAfter: 0 });
  await setRule({ isActive: false });
  await sendSecondMessage(id);
  expect(sent).toHaveLength(2);
  await setRule({ isActive: true });
  refuse = { code: 10, message: 'fora da janela' };
  await sendSecondMessage(id);
  expect((await read(id)).secondSentAt).toBeNull();
});

it('um toque depois da regra desligada ou excluída não envia nada', async () => {
  await setRule(opening);
  const id = await ask();
  await setRule({ isActive: false });
  await tap();
  expect(await read(id)).toMatchObject({ status: 'no_match' });
  expect(sent).toHaveLength(1);
});

it('uma recusa da abertura vira falha, sem envio do conteúdo', async () => {
  await setRule(opening);
  refuse = { code: 100, message: 'Invalid button template' };
  const id = await ask();
  expect((await read(id)).status).toBe('matched_failed');
  expect(await db.select().from(dedupSends)).toEqual([]);
  expect(publicReplies).toEqual([]);
});

it('conta quem ainda não tocou e não acusa fila parada após um toque tardio', async () => {
  await setRule(opening);
  const id = await ask({ receivedAt: new Date(Date.now() - 3600_000) });
  expect((await ruleResults(rule, 7)).total).toMatchObject({ matched: 1, sent: 0, waiting: 1 });
  expect(await funnel(new Date(0))).toMatchObject({ matched: 1, sent: 0 });
  await db.update(events).set({ status: 'pending', tappedAt: new Date() }).where(eq(events.id, id));
  expect((await readHealth()).queue.stuck).toBe(0);
  await db.update(events).set({ tappedAt: null });
  expect((await readHealth()).queue.stuck).toBe(1);
});

it('um toque depois de uma falha entrega o que faltou', async () => {
  await setRule(opening);
  const id = await ask();
  const payload = button().payload!;
  refuse = { code: 1, message: 'instável' };
  await tap(payload);
  expect((await read(id)).status).toBe('matched_failed');
  refuse = null;
  // Também cobre a abertura que chegou sem confirmação da Meta.
  await db.update(events).set({ step: null }).where(eq(events.id, id));
  await tap(payload);
  expect(texts()[1]).toEqual(['dm', 'Aqui está, pessoa.exemplo.']);
  expect((await read(id)).status).toBe('matched_sent');
  expect(await tap(payload)).toBe(0);
});

it('o painel salva, desliga e valida as etapas, e a API as preserva', async () => {
  const form = { intentMode: null, primaryTerm: 'guia', variations: [], dmMessage: 'Oi', replyText: null, isActive: true, fuzzyEnabled: true, mediaId: null, buttons: [] };
  const full = { opening: { message: 'Toque', button: 'Quero' }, follow: { message: 'Siga', button: 'Já sigo' }, second: { message: 'E aí?', delayMin: 1380 } };
  const saved = async () => (await db.select().from(keywords))[0];
  await updateKeyword(rule, { ...form, ...full });
  const expected = { openingMessage: 'Toque', openingButton: 'Quero', followMessage: 'Siga', followButton: 'Já sigo', secondMessage: 'E aí?', secondDelayMin: 1380 };
  expect(await saved()).toMatchObject(expected);
  vi.stubEnv('MANOCHAT_API_TOKEN', 'f'.repeat(64));
  const response = await saveByApi(new NextRequest('http://localhost/api/keywords', { method: 'POST', body: JSON.stringify({ primaryTerm: 'guia', dmMessage: 'Novo' }), headers: { authorization: 'Bearer ' + 'f'.repeat(64) } }));
  expect(response.status).toBe(200);
  expect(await saved()).toMatchObject({ dmMessage: 'Novo', ...expected });
  for (const bad of [
    { opening: { message: '', button: 'x' } }, { opening: { message: 'x', button: '' } }, { opening: { message: 'x', button: 'x'.repeat(21) } }, { follow: { message: 'x'.repeat(641), button: 'x' } },
    { second: { message: 'é'.repeat(501), delayMin: 0 } }, { second: { message: 'x', delayMin: -1 } }, { second: { message: 'x', delayMin: 1381 } }, { second: { message: 'x', delayMin: 0.5 } }, { opening: 'x' }
  ]) await expect(updateKeyword(rule, { ...form, ...bad })).rejects.toThrow();
  await updateKeyword(rule, form);
  expect(await saved()).toMatchObject({ openingMessage: null, openingButton: null, followMessage: null, followButton: null, secondMessage: null, secondDelayMin: 0 });
});

it('o toque simulado existe só na demonstração', async () => {
  await setRule(opening);
  const id = await ask();
  await expect(simulateTap(id)).rejects.toThrow('demonstração');
  expect((await read(id)).status).toBe('awaiting_tap');
  vi.stubEnv('MANOCHAT_MODE', 'demo');
  await simulateTap(id);
  expect(queue).toHaveBeenCalledWith('process-event', { eventId: id });
  await processEvent(id);
  // A demonstração percorre as etapas sem falar com a Meta.
  expect(sent).toHaveLength(1);
  expect((await read(id)).status).toBe('matched_sent');
  await expect(simulateTap(id)).rejects.toThrow('não aguarda');
});

it('o intervalo entre envios não barra a mensagem prometida no convite', async () => {
  await db.insert(settings).values({ accountId: account, globalUserCooldownH: 24 });
  await setRule(opening);
  const id = await ask();
  await tap();
  expect((await read(id)).status).toBe('matched_sent');
});

it('as mensagens das etapas não parecem uma conversa humana', async () => {
  await setRule({ ...opening, secondMessage: 'E aí?' });
  const id = await ask();
  await tap();
  await sendSecondMessage(id);
  const echo = (mid: string) => db.insert(events).values({ accountId: account, eventType: 'dm', status: 'self_ignored', metaEventId: mid, metaObjectId: '42', fromIgUserId: '101', rawPayload: {}, receivedAt: new Date(Date.now() - 1000) });
  for (const mid of ['m1', 'm2', 'm3']) await echo(mid);
  expect(await hasActiveHumanThread(account, '42', 24)).toBe(false);
  await echo('escrita-por-alguem');
  expect(await hasActiveHumanThread(account, '42', 24)).toBe(true);
});

it('um convite sem toque também expira', async () => {
  await setRule(opening);
  await ask();
  await db.update(events).set({ receivedAt: new Date(0), processedAt: new Date(0) });
  await prune(readRetention({ MANOCHAT_RETENTION_EVENTS_DAYS: '30' }));
  expect(await db.$count(events)).toBe(0);
});
