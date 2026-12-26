import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { accounts, db, events, keywords, linkSends, links } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { logger } from '@/lib/logger';

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'admin@example.org' } }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { createKeyword, deleteKeyword, updateKeyword } from '@/app/(admin)/keywords/actions';
import { POST } from '@/app/api/keywords/route';
import { GET, HEAD } from '@/app/r/[token]/route';
import { ruleClicks } from '@/lib/links';
import { processEvent } from '@/worker/handlers/process-event';
import { prune, readRetention } from '@/worker/retention';

const TOKEN = 'f'.repeat(64);
let accountId: string;
let answer: (body: any) => Response;
let sent: { url: string; body: any }[];
const ok = () => Response.json({ message_id: randomUUID() });

beforeEach(async () => {
  vi.stubEnv('MASTER_KEY', randomBytes(32).toString('hex'));
  vi.stubEnv('MANOCHAT_MODE', 'live');
  vi.stubEnv('NEXTAUTH_URL', 'https://chat.example.org');
  vi.stubEnv('MANOCHAT_API_TOKEN', TOKEN);
  answer = ok;
  sent = [];
  vi.stubGlobal('fetch', vi.fn(async (input: URL | string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    sent.push({ url: String(input), body });
    return answer(body);
  }));
  await db.delete(accounts);
  [{ id: accountId }] = await db.insert(accounts).values({ igUserId: '101', igUsername: 'conta', igAccessToken: encrypt('ficticio'), metaAppId: '1', webhookVerifyToken: 'v' }).returning();
});
afterEach(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); await db.delete(accounts); });

const rule = { intentMode: null, primaryTerm: 'guia', variations: [], dmMessage: 'Oi, {username}! Seu guia está pronto.', replyText: null, isActive: true, fuzzyEnabled: false, mediaId: null };
const two = [{ title: 'Abrir o guia', url: 'https://example.org/guia?a=1' }, { title: 'Ver a turma', url: 'https://example.org/turma' }];
async function create(over: object = {}) {
  await createKeyword({ ...rule, buttons: two, accountId, ...over });
  const [saved] = await db.select().from(keywords);
  return saved.id;
}
async function comment(over: Partial<typeof events.$inferInsert> = {}) {
  const [event] = await db.insert(events).values({ accountId, eventType: 'comment', metaEventId: 'c' + randomUUID(), metaObjectId: 'm1', fromIgUserId: 'p' + randomUUID(),
    fromUsername: 'pessoa.exemplo', rawText: 'guia', status: 'pending', rawPayload: {}, ...over }).returning();
  await processEvent(event.id);
  return (await db.select().from(events).where(eq(events.id, event.id)))[0];
}
const buttonsOf = (body: any): { type: string; title: string; url: string }[] => body.message.attachment.payload.buttons;
const open = (url: string, handler = GET, agent = 'Mozilla/5.0 Instagram') => {
  const token = new URL(url).pathname.slice(3);
  return handler(new NextRequest(url, { headers: { 'user-agent': agent } }), { params: Promise.resolve({ token }) });
};
const shown = () => db.select().from(links).orderBy(links.position);

it('envia os botões com um endereço próprio e conta uma pessoa por mensagem', async () => {
  const id = await create();
  expect((await comment()).status).toBe('matched_sent');
  const { recipient, message } = sent[0].body;
  expect(recipient).toHaveProperty('comment_id');
  expect(message.attachment).toMatchObject({ type: 'template', payload: { template_type: 'button', text: 'Oi, pessoa.exemplo! Seu guia está pronto.' } });
  expect(message.text).toBeUndefined();
  const [first, second] = buttonsOf(sent[0].body);
  expect(first).toMatchObject({ type: 'web_url', title: 'Abrir o guia', url: expect.stringMatching(/^https:\/\/chat\.example\.org\/r\/[A-Za-z0-9_-]{22}$/) });
  expect(second.url).not.toBe(first.url);
  await comment();
  const other = buttonsOf(sent[1].body)[0];
  expect(other.url).not.toBe(first.url);

  for (const url of [first.url, first.url, second.url]) {
    const response = await open(url);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(url === first.url ? two[0].url : two[1].url);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  }
  expect((await ruleClicks()).get(id)).toEqual({ sent: 2, clicked: 1 });
});

it('não conta robôs de prévia nem consulta sem abertura', async () => {
  const id = await create();
  await comment();
  const [{ url }] = buttonsOf(sent[0].body);
  for (const agent of ['facebookexternalhit/1.1', 'meta-externalagent/1.1', 'Googlebot/2.1', 'Slackbot-LinkExpanding 1.0', 'WhatsApp/2.23']) expect((await open(url, GET, agent)).status).toBe(302);
  expect((await open(url, HEAD)).status).toBe(302);
  expect((await ruleClicks()).get(id)).toEqual({ sent: 1, clicked: 0 });
  await open(url, GET, 'Mozilla/5.0 (Linux; Android 13; CUBOT X70) Instagram');
  expect((await ruleClicks()).get(id)).toEqual({ sent: 1, clicked: 1 });
});

it('uma falha do banco não leva o código do link ao registro', async () => {
  await create();
  await comment();
  const [{ url }] = buttonsOf(sent[0].body);
  const log = vi.spyOn(logger, 'error');
  vi.spyOn(db, 'update').mockImplementationOnce(() => { throw new Error('Failed query params: ' + url); });
  expect((await open(url)).status).toBe(503);
  expect(log).toHaveBeenCalledOnce();
  expect(JSON.stringify(log.mock.calls)).not.toContain(new URL(url).pathname.slice(3));
});

it('só redireciona para um endereço cadastrado', async () => {
  await create();
  await comment();
  const base = 'https://chat.example.org/r/';
  for (const token of ['x', randomBytes(16).toString('base64url'), 'A'.repeat(5000), '..%2F..%2Flogin', 'https:%2F%2Fexample.net', "' or 1=1 --"]) {
    const response = await GET(new NextRequest(base + 'x?url=https://example.net'), { params: Promise.resolve({ token }) });
    expect(response.status).toBe(404);
    expect(response.headers.get('location')).toBeNull();
  }
  expect((await db.select().from(linkSends)).every(row => row.clicks === 0)).toBe(true);
});

it('se a Meta recusar os botões, envia o texto com os links', async () => {
  const id = await create();
  answer = body => body.message.attachment ? Response.json({ error: { code: 100, message: '(#100) Button template is not supported' } }, { status: 400 }) : ok();
  expect((await comment()).status).toBe('matched_sent');
  expect(sent).toHaveLength(2);
  const urls = buttonsOf(sent[0].body).map(button => button.url);
  expect(sent[1].body.message).toEqual({ text: 'Oi, pessoa.exemplo! Seu guia está pronto.\n\nAbrir o guia: ' + urls[0] + '\nVer a turma: ' + urls[1] });
  await open(urls[0]);
  expect((await ruleClicks()).get(id)).toEqual({ sent: 1, clicked: 1 });
});

it('outras recusas não geram segundo envio nem entram na conta', async () => {
  const id = await create();
  const log = vi.spyOn(logger, 'warn');
  for (const error of [{ code: 10, message: 'outside of allowed window' }, { code: 1, message: 'template' }, { code: 100, message: 'Invalid parameter pessoa.exemplo' }]) {
    sent = [];
    answer = () => Response.json({ error }, { status: 400 });
    expect((await comment()).status).toBe('matched_failed');
    expect(sent).toHaveLength(1);
  }
  expect((await ruleClicks()).get(id)).toBeUndefined();
  expect(JSON.stringify(log.mock.calls)).not.toContain('pessoa.exemplo');
});

it('preserva a mensagem simples quando não há botões', async () => {
  await create({ buttons: [], dmMessage: 'Veja https://example.org/guia' });
  await comment();
  expect(sent[0].body.message).toEqual({ text: 'Veja https://example.org/guia' });
  expect(await db.$count(linkSends)).toBe(0);
});

it('usa o nome de quem recebe na DM e no comentário, e omite quando não sabe', async () => {
  await create({ buttons: [], replyText: '@{username}, confira a sua caixa de entrada.' });
  await comment({ fromUsername: '$& falso' });
  expect(sent[0].body.message.text).toBe('Oi! Seu guia está pronto.');
  expect(new URL(sent[1].url).searchParams.get('message')).toBe('Confira a sua caixa de entrada.');

  sent = [];
  await comment();
  expect(new URL(sent[1].url).searchParams.get('message')).toBe('@pessoa.exemplo, confira a sua caixa de entrada.');
  const direct = { eventType: 'dm', metaObjectId: null, fromUsername: null };
  sent = [];
  answer = body => body ? ok() : Response.json({ username: 'nome_da_meta', id: '777' });
  await comment({ ...direct, fromIgUserId: '777' });
  expect(sent[0].url).toMatch(/\/777\?fields=username$/);
  expect(sent[1].body.message.text).toBe('Oi, nome_da_meta! Seu guia está pronto.');

  sent = [];
  answer = body => body ? ok() : Response.json({ error: { code: 230 } }, { status: 400 });
  expect((await comment({ ...direct, fromIgUserId: '778' })).status).toBe('matched_sent');
  expect(sent[1].body.message.text).toBe('Oi! Seu guia está pronto.');
});

it('editar, tirar ou excluir a regra mantém os links já enviados', async () => {
  const id = await create();
  await comment();
  const [guide, group] = buttonsOf(sent[0].body);
  const [saved] = await shown();
  await open(guide.url);
  await updateKeyword(id, { ...rule, buttons: [{ id: saved.id, title: 'Guia novo', url: 'https://example.org/novo' }] });
  expect((await open(guide.url)).headers.get('location')).toBe('https://example.org/novo');
  expect((await open(group.url)).headers.get('location')).toBe(two[1].url);
  expect((await ruleClicks()).get(id)).toEqual({ sent: 1, clicked: 1 });
  sent = [];
  await comment();
  expect(buttonsOf(sent[0].body).map(button => button.title)).toEqual(['Guia novo']);
  await deleteKeyword(id);
  expect((await open(guide.url)).headers.get('location')).toBe('https://example.org/novo');
});

it('uma regra não altera o botão de outra', async () => {
  const id = await create();
  const [mine] = await shown();
  await createKeyword({ ...rule, primaryTerm: 'outra', buttons: [{ id: mine.id, title: 'Trocado', url: 'https://example.net/' }], accountId });
  const rows = await db.select().from(links).where(eq(links.keywordId, id)).orderBy(links.position);
  expect(rows.map(row => [row.title, row.url])).toEqual(two.map(button => [button.title, button.url]));
  expect(await db.$count(links)).toBe(3);
});

it('recusa botões e mensagens fora do limite', async () => {
  const button = two[0];
  for (const over of [
    { buttons: Array(4).fill(button) }, { buttons: [{ ...button, title: '' }] }, { buttons: [{ ...button, title: 'x'.repeat(21) }] },
    ...['javascript:alert(1)', 'data:text/html,x', '/guia', 'https://', 'ftp://example.org/', 'https://example.org/' + 'x'.repeat(2000), 'https://usuario:senha@example.org/'].map(url => ({ buttons: [{ ...button, url }] })),
    { buttons: [{ ...button, url: 'https://example.org/' + 'é'.repeat(700) }] }, { dmMessage: 'é'.repeat(351) },
    { dmMessage: 'x'.repeat(641) }, { dmMessage: 'x'.repeat(625) + '{username}' }, { buttons: [], dmMessage: 'é'.repeat(501) }
  ]) await expect(create(over)).rejects.toThrow();
  expect(await db.$count(keywords)).toBe(0);
  expect(await db.$count(links)).toBe(0);
  await create({ buttons: [], dmMessage: 'é'.repeat(500) });
});

it('a versão em texto cabe no limite mesmo com a mensagem mais longa', async () => {
  await create({ dmMessage: 'é'.repeat(350), buttons: Array.from({ length: 3 }, (_, i) => ({ title: 'ã'.repeat(20), url: 'https://example.org/' + i })) });
  answer = body => body.message.attachment ? Response.json({ error: { code: 100, message: 'template' } }, { status: 400 }) : ok();
  expect((await comment()).status).toBe('matched_sent');
  expect(new TextEncoder().encode(sent[1].body.message.text).length).toBeLessThanOrEqual(1000);
});

it('a API cria, preserva, troca e retira os botões', async () => {
  const post = async (body: object) => {
    const response = await POST(new NextRequest('http://localhost/api/keywords', { method: 'POST', body: JSON.stringify({ primaryTerm: 'guia', dmMessage: 'Aqui está.', ...body }),
      headers: { authorization: 'Bearer ' + TOKEN, 'x-forwarded-for': '203.0.113.' + Math.floor(Math.random() * 250) } }));
    return { status: response.status, body: await response.json() };
  };
  const urls = async () => (await shown()).filter(link => link.position !== null).map(link => link.url);
  expect((await post({ buttons: two })).status).toBe(201);
  const [before] = await shown();
  expect((await post({ dmMessage: 'Outro texto.' })).status).toBe(200);
  expect(await urls()).toEqual(two.map(button => button.url));
  // Um texto que só cabe sem botões não pode apagar nem quebrar os que já existem.
  expect(await post({ dmMessage: 'x'.repeat(700) })).toMatchObject({ status: 400, body: { error: 'message_too_long' } });
  expect((await db.select().from(keywords))[0].dmMessage).toBe('Outro texto.');
  expect((await post({ buttons: [two[1], two[0]], dmMessage: 'Outro texto.' })).status).toBe(200);
  expect(await urls()).toEqual([two[1].url, two[0].url]);
  expect((await shown())[1].id).toBe(before.id);
  const same = { dmMessage: 'Outro texto.', seExistir: 'recusar' };
  expect((await post(same)).status).toBe(200);
  expect((await post({ ...same, buttons: [two[1], two[0]] })).status).toBe(200);
  expect((await post({ ...same, buttons: [two[0]] })).status).toBe(409);
  expect((await post({ buttons: [] })).status).toBe(200);
  expect(await urls()).toEqual([]);
  expect((await post({ buttons: [{ ...two[0], id: before.id }] })).status).toBe(400);
  expect((await post({ dmMessage: 'x'.repeat(1001) })).status).toBe(400);
});

it('na homologação, o envio com botões passa pela lista de visitantes', async () => {
  vi.stubEnv('MANOCHAT_MODE', 'test');
  await db.update(accounts).set({ testVisitorIds: ['900', '901'], testReplies: true, testSince: new Date(0) });
  await create();
  const event = await comment({ fromIgUserId: '900', testRevision: 0 });
  expect(event.status).toBe('matched_sent');
  expect((await open(buttonsOf(sent[0].body)[0].url)).status).toBe(302);
  // A Meta pode entregar sem que a confirmação chegue. O link precisa abrir mesmo assim.
  sent = [];
  answer = () => { throw new Error('conexão perdida'); };
  expect((await comment({ fromIgUserId: '901', testRevision: 0 })).status).toBe('matched_failed');
  expect((await open(buttonsOf(sent[0].body)[0].url)).status).toBe(302);
});

it('apagar eventos antigos mantém os links e a contagem', async () => {
  const id = await create();
  await comment();
  const [{ url }] = buttonsOf(sent[0].body);
  answer = () => { throw new Error('conexão perdida'); };
  await comment();
  const [{ url: lost }] = buttonsOf(sent[1].body);
  await open(url);
  await db.update(events).set({ receivedAt: new Date(0), processedAt: new Date(0) });
  await prune(readRetention({ MANOCHAT_RETENTION_EVENTS_DAYS: '30' }));
  expect(await db.$count(events)).toBe(0);
  for (const each of [url, lost]) expect((await open(each)).status).toBe(302);
  // Nada além da contagem fica na linha. Uma data permitiria achar a pessoa em `dedup_sends`.
  expect(Object.keys((await db.select().from(linkSends))[0]).sort()).toEqual(['clicks', 'delivered', 'eventId', 'id', 'linkId']);
  expect((await ruleClicks()).get(id)).toEqual({ sent: 1, clicked: 1 });
});
