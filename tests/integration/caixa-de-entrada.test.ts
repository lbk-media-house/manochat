import { randomBytes } from 'node:crypto';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { accounts, db } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { inboxAccount, inboxProblem, listConversations, readConversation } from '@/lib/ig/inbox';
import { GraphError } from '@/lib/ig/connection';
import { sendReply } from '@/app/(admin)/inbox/actions';

let session: unknown = null;
vi.mock('next-auth', () => ({ getServerSession: async () => session }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const own = { id: '1000', username: 'conta_exemplo' }, visitor = { id: '42', username: 'visitante' };
const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
const message = (id: string, hours: number, from: object, text?: string) => ({ id, created_time: ago(hours), from, message: text });
const thread = (extra: object = {}) => ({ id: 'conversa=1', updated_time: ago(1), participants: { data: [own, visitor] },
  messages: { data: [message('m3', 1, own, 'Oi!'), message('m2', 2, visitor), message('m1', 3, visitor, 'guia')] }, ...extra });

type Call = { url: URL; method: string; body: { recipient: object; message: object } | null; auth: string | null };
let calls: Call[] = [], reply: (call: Call) => Response | Promise<Response>, account: string;
const sends = () => calls.filter(call => call.method === 'POST');
const failure = (code: number, status = 400) => Response.json({ error: { code, message: 'segredo da Meta' } }, { status });

beforeEach(async () => {
  await db.delete(accounts);
  vi.stubEnv('MASTER_KEY', randomBytes(32).toString('hex')); vi.stubEnv('MANOCHAT_MODE', 'live'); vi.stubEnv('MANOCHAT_IG_LOGIN', 'instagram');
  session = { user: { email: 'admin@example.invalid' } }; calls = [];
  [{ id: account }] = await db.insert(accounts).values({ igUserId: '1000', igUsername: 'conta_exemplo', igAccessToken: encrypt('credencial'), metaAppId: '1', webhookVerifyToken: 'v' }).returning();
  reply = call => Response.json(call.method === 'POST' ? { message_id: 'novo' } : thread());
  vi.stubGlobal('fetch', async (input: URL | string, init: RequestInit = {}) => {
    const call = { url: new URL(input), method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : null, auth: new Headers(init.headers).get('authorization') };
    calls.push(call);
    return reply(call);
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
afterAll(async () => { await db.delete(accounts); });
const load = async () => (await inboxAccount(account))!;

it('lista as conversas da conta nos dois logins, sem a credencial no endereço', async () => {
  reply = () => Response.json({ data: [thread(), thread({ id: 'grupo', participants: { data: [own, visitor, { id: '43' }] } })], paging: { next: 'https://exemplo/?access_token=x', cursors: { after: 'c2' } } });
  const { conversations, next } = await listConversations(await load(), 'c1');
  expect(next).toBe('c2');
  expect(conversations[0]).toMatchObject({ id: 'conversa=1', person: visitor });
  expect(conversations[0].messages.at(-1)).toMatchObject({ own: true, text: 'Oi!' });
  expect(conversations[1].person).toBeNull();
  expect(calls[0].url.href).toMatch(/^https:\/\/graph\.instagram\.com\/v27\.0\/me\/conversations\?/);
  expect(Object.fromEntries(calls[0].url.searchParams)).toMatchObject({ platform: 'instagram', limit: '25', after: 'c1' });
  expect(calls[0].url.href).not.toContain('credencial');
  expect(calls[0].auth).toBe('Bearer credencial');

  vi.stubEnv('MANOCHAT_IG_LOGIN', 'unified');
  await listConversations(await load());
  expect(calls[1].url.href).toMatch(/^https:\/\/graph\.facebook\.com\/v27\.0\/1000\/conversations\?/);
});

it('uma conversa com defeito não derruba a lista', async () => {
  reply = ({ url }) => url.searchParams.get('fields') === 'updated_time' ? Response.json({ data: [{ id: 'a', updated_time: ago(1) }] }) : failure(1, 500);
  const { conversations } = await listConversations(await load());
  expect(conversations).toMatchObject([{ id: 'a', person: null, messages: [] }]);
  expect(calls).toHaveLength(3);
  reply = () => failure(1, 500);
  await expect(listConversations(await load())).rejects.toThrow(GraphError);
  calls = []; reply = () => failure(190);
  await expect(listConversations(await load())).rejects.toThrow(GraphError);
  expect(calls).toHaveLength(1);
});

it('explica o problema sem repetir o texto da Meta', async () => {
  const texts = [190, 10, 613, 999].map(code => inboxProblem(new GraphError(code)));
  expect(new Set(texts).size).toBe(4);
  expect(inboxProblem(new Error('segredo'))).toBe(texts[3]);
  reply = () => failure(10);
  expect(await sendReply(account, 'conversa=1', 'oi')).toBe(texts[1]);
});

it('ordena as mensagens e abre a resposta até 24 horas depois da última da pessoa', async () => {
  const open = (await readConversation(await load(), 'conversa=1'))!;
  expect(open.messages.map(item => [item.id, item.own, item.text])).toEqual([['m1', false, 'guia'], ['m2', false, null], ['m3', true, 'Oi!']]);
  expect(open.repliesUntil.getTime()).toBeGreaterThan(Date.now() + 21 * 3600_000);
  reply = () => Response.json(thread({ messages: { data: [message('m3', 1, own, 'Oi!')] } }));
  expect((await readConversation(await load(), 'conversa=1'))!.repliesUntil.getTime()).toBeLessThan(Date.now());
  // Uma mensagem sem remetente não abre o prazo.
  reply = () => Response.json(thread({ messages: { data: [{ id: 'm4', created_time: ago(1), message: 'oi' }] } }));
  expect(await sendReply(account, 'conversa=1', 'oi')).toMatch(/24 horas/);
});

it('responde para quem a Meta indica, na conta da conversa', async () => {
  expect(await sendReply(account, 'conversa=1', '  Temos sim!  ')).toBeNull();
  expect(sends()).toHaveLength(1);
  expect(sends()[0].body).toEqual({ recipient: { id: '42' }, message: { text: 'Temos sim!' } });
  expect(sends()[0].url.pathname).toBe('/v27.0/me/messages');
});

it('não envia fora do prazo, em grupo, sem texto, com texto longo ou sem sessão', async () => {
  reply = () => Response.json(thread({ messages: { data: [message('m1', 24.01, visitor, 'guia')] } }));
  expect(await sendReply(account, 'conversa=1', 'oi')).toMatch(/24 horas/);
  reply = () => Response.json(thread({ participants: { data: [own, visitor, { id: '43' }] } }));
  expect(await sendReply(account, 'conversa=1', 'oi')).toMatch(/destinatário único/);
  for (const text of ['', '   ', 'é'.repeat(501)]) await expect(sendReply(account, 'conversa=1', text)).rejects.toThrow();
  session = null;
  await expect(sendReply(account, 'conversa=1', 'oi')).rejects.toThrow('unauthorized');
  expect(sends()).toHaveLength(0);
});

it('um endereço forjado não chega à Meta', async () => {
  for (const id of ['../me', 'a/b', 'a?fields=x', '..', '.', 'a#b', 'a%2Fb', ' ', 'x'.repeat(513), 'a\0b']) {
    expect(await readConversation(await load(), id), id).toBeNull();
    expect(await sendReply(account, id, 'oi'), id).toMatch(/destinatário único/);
  }
  for (const id of ['', 'x', "' or 1=1", crypto.randomUUID()]) expect(await sendReply(id, 'conversa=1', 'oi'), id).toMatch(/não está disponível/);
  expect(calls).toHaveLength(0);
  // Um ID que parece um endereço continua dentro da versão da API.
  await readConversation(await load(), 'https:..');
  expect(calls[0].url.pathname).toBe('/v27.0/https:..');
  await db.update(accounts).set({ isActive: false });
  expect(await sendReply(account, 'conversa=1', 'oi')).toMatch(/não está disponível/);
  expect(calls).toHaveLength(1);
});

it('uma recusa e uma falta de resposta no envio são contadas de formas diferentes', async () => {
  reply = ({ method }) => method === 'POST' ? failure(10, 403) : Response.json(thread());
  expect(await sendReply(account, 'conversa=1', 'oi')).toMatch(/recusou/);
  // Uma falha da própria Meta não garante que a mensagem deixou de sair.
  reply = ({ method }) => method === 'POST' ? failure(2, 500) : Response.json(thread());
  expect(await sendReply(account, 'conversa=1', 'oi')).toMatch(/Confira a conversa/);
  reply = ({ method }) => { if (method === 'POST') throw new TypeError('rede'); return Response.json(thread()); };
  expect(await sendReply(account, 'conversa=1', 'oi')).toMatch(/Confira a conversa/);
  expect(sends()).toHaveLength(3);
});

it('a demonstração mostra conversas inventadas e a homologação não abre nenhuma', async () => {
  vi.stubEnv('MANOCHAT_MODE', 'demo');
  const { conversations } = await listConversations(await load());
  expect(conversations.length).toBeGreaterThan(1);
  expect((await readConversation(await load(), conversations[0].id))!.repliesUntil.getTime()).toBeGreaterThan(Date.now());
  expect(await sendReply(account, conversations[0].id, 'oi')).toMatch(/demonstração/);
  vi.stubEnv('MANOCHAT_MODE', 'test');
  expect(await inboxAccount(account)).toBeNull();
  expect(calls).toHaveLength(0);
});
