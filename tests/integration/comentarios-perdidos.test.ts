import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { accounts, db, events, igMedia, keywords } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { bindNextPosts, recoverComments, recoveryEnabled } from '@/lib/ig/recover';
import { NEXT_POST } from '@/lib/next-post';
import { processEvent } from '@/worker/handlers/process-event';
import { readHealth, recoveredToday } from '@/lib/health';

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'admin@example.org' } }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
import { updateKeyword } from '@/app/(admin)/keywords/actions';

const MINUTE = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE);
type Comment = Record<string, unknown>;
const comment = (id: string, minutes: number, over: Comment = {}): Comment => ({
  id, text: 'guia', timestamp: ago(minutes).toISOString().replace('.000Z', '+0000'), hidden: false, from: { id: 'p' + id, username: 'pessoa_' + id }, ...over
});

let posts: { id: string; minutes: number }[];
let comments: Record<string, Comment[][]>;
let refused: Record<string, number>;
const calls: string[] = [];
let sent: string[];
let replies: string[];
let during: (() => Promise<unknown>) | null;
let account: string;

const meta = vi.fn(async (input: URL | string, init?: RequestInit) => {
  const url = new URL(input);
  const path = url.pathname.replace('/v27.0/', '');
  if (init?.method === 'POST' && path.endsWith('/comments')) { replies.push(path); return Response.json({ id: 'r' }); }
  if (init?.method === 'POST') {
    sent.push(JSON.parse(String(init.body)).recipient.comment_id);
    return Response.json({ message_id: 'm' + sent.length });
  }
  calls.push(path);
  if (refused[path]) return Response.json({ error: { code: refused[path], message: 'segredo' } }, { status: 400 });
  if (path === 'me') return Response.json({ user_id: '101', username: 'conta_um' });
  if (path === 'me/media') return Response.json({ data: posts.map(post => ({ id: post.id, permalink: `https://www.instagram.com/p/Demo${post.id}/`, timestamp: ago(post.minutes).toISOString() })) });
  if (during) { await during(); during = null; }
  const media = path.split('/')[0];
  const page = Number(url.searchParams.get('after') ?? 0);
  const pages = comments[media] ?? [[]];
  return Response.json({ data: pages[page], paging: pages[page + 1] ? { next: `https://graph.instagram.com/v27.0/${path}?after=${page + 1}&access_token=vazado` } : {} });
});

const rule = async (over: Partial<typeof keywords.$inferInsert> = {}) => (await db.insert(keywords)
  .values({ accountId: account, primaryTerm: 'guia', dmMessage: 'Oi', createdAt: ago(2000), updatedAt: ago(2000), ...over }).returning())[0].id;
const found = async () => (await db.select().from(events)).map(event => event.metaEventId).sort();
async function settle() {
  for (const { id } of await db.select({ id: events.id }).from(events).where(eq(events.status, 'pending'))) await processEvent(id);
  return Object.fromEntries((await db.select().from(events)).map(event => [event.metaEventId, event.status]));
}

beforeEach(async () => {
  vi.stubEnv('MASTER_KEY', randomBytes(32).toString('hex'));
  vi.stubEnv('MANOCHAT_MODE', 'live');
  vi.stubEnv('MANOCHAT_RECOVER_COMMENTS', 'on');
  vi.stubGlobal('fetch', meta);
  posts = [{ id: '11', minutes: 600 }, { id: '12', minutes: 3000 }];
  comments = {};
  refused = {};
  sent = [];
  replies = [];
  during = null;
  calls.length = 0;
  await db.delete(accounts);
  [{ id: account }] = await db.insert(accounts).values({ igUserId: '101', igUsername: 'conta_um', igAccessToken: encrypt('token'), metaAppId: '1', webhookVerifyToken: 'v', updatedAt: ago(5000) }).returning();
});
afterEach(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); await db.delete(accounts); });

it('responde ao comentário que não chegou e só uma vez', async () => {
  await rule();
  comments['11'] = [[comment('1', 30), comment('2', 40, { text: 'lindo' })]];
  await db.insert(events).values({ accountId: account, eventType: 'comment', status: 'matched_sent', metaEventId: '2', fromIgUserId: 'p2', rawPayload: {} });
  expect(await recoverComments()).toBe(1);
  expect(await settle()).toEqual({ 1: 'matched_sent', 2: 'matched_sent' });
  expect(sent).toEqual(['1']);
  expect(await recoverComments()).toBe(0);
  const [event] = await db.select().from(events).where(eq(events.metaEventId, '1'));
  expect(event).toMatchObject({ metaObjectId: '11', fromIgUserId: 'p1', fromUsername: 'pessoa_1', rawText: 'guia' });
  // A chegada tardia não pode parecer uma fila parada.
  expect(event.receivedAt.getTime()).toBeGreaterThan(Date.now() - MINUTE);
  expect(await recoveredToday()).toBe(1);
  // A rota pública usa esta leitura e não pode varrer os eventos.
  expect(await readHealth()).not.toHaveProperty('recovered');
});

it('deixa de fora o que não deve ser respondido', async () => {
  await rule();
  comments['11'] = [[
    comment('recente', 2), comment('oculto', 30, { hidden: true }), comment('sem-autor', 30, { from: undefined }),
    comment('da-conta', 30, { from: { id: '101', username: 'conta_um' } }), comment('da-conta-pelo-nome', 30, { from: { id: '999', username: 'Conta_Um' } }),
    comment('ja-respondido', 30, { replies: { data: [{ id: 'r', from: { id: '101' } }] } }),
    comment('data-errada', 30, { timestamp: 'ontem' }), comment('sem-data', 30, { timestamp: undefined }), null as never,
    comment('talvez-respondido', 30, { replies: { data: [{ id: 'r', from: { id: 'p5' } }], paging: { next: 'https://graph.instagram.com/x' } } }),
    comment('conversa-de-terceiros', 30, { replies: { data: [{ id: 'r', from: { id: 'p5' } }] } }),
    comment('antigo', 60 * 24 + 5)
  ]];
  await recoverComments();
  expect(await found()).toEqual(['conversa-de-terceiros']);
});

it('para de paginar ao sair do período e não segue páginas sem fim', async () => {
  await rule();
  posts = [posts[0]];
  comments['11'] = [[comment('1', 30)], [comment('2', 60 * 25)], [comment('3', 60 * 26)]];
  await recoverComments();
  expect(calls.filter(path => path === '11/comments')).toHaveLength(2);
  calls.length = 0;
  comments['11'] = Array.from({ length: 40 }, (_, i) => [comment('x' + i, 30)]);
  await recoverComments();
  expect(calls.filter(path => path === '11/comments')).toHaveLength(10);
});

it('entrega aos poucos, começando por quem comentou antes', async () => {
  await rule();
  comments['11'] = [Array.from({ length: 70 }, (_, i) => comment(String(100 + i), 30 + i))];
  expect(await recoverComments()).toBe(50);
  expect((await found())[0]).toBe('120');
  expect(await recoverComments()).toBe(20);
});

it('uma regra não alcança comentários anteriores a ela nem à conexão da conta', async () => {
  await rule({ updatedAt: ago(60) });
  comments['11'] = [[comment('depois', 30), comment('antes', 90)]];
  await recoverComments();
  expect(await settle()).toEqual({ depois: 'matched_sent', antes: 'no_match' });
  await db.delete(events);
  await db.update(accounts).set({ updatedAt: ago(20) });
  expect(await recoverComments()).toBe(0);
});

it('procura só nas publicações que têm regra', async () => {
  await rule({ isActive: false });
  await recoverComments();
  expect(calls.filter(path => path.endsWith('/comments'))).toEqual([]);
  await rule({ mediaId: '12', primaryTerm: 'aula' });
  await db.insert(igMedia).values(['11', '12'].map(id => ({ id, accountId: account, permalink: 'https://www.instagram.com/p/Demo' + id + '/', shortcode: 'Demo' + id })));
  // Só entra o que foi lido da própria conta. Um token pode alcançar mais de uma.
  await rule({ mediaId: '77', primaryTerm: 'aula' });
  for (const mediaId of [NEXT_POST, 'me/accounts?x=', '../oauth', '11/../me']) await rule({ mediaId, primaryTerm: 'curso' });
  await recoverComments();
  expect(calls).toEqual(['me', '12/comments']);
  calls.length = 0;
  await db.update(keywords).set({ isActive: true });
  await recoverComments();
  expect(calls.filter(path => path.endsWith('/comments')).sort()).toEqual(['11/comments', '12/comments']);
});

it('uma publicação recusada não impede as outras, e o limite da Meta encerra a busca', async () => {
  await rule();
  comments['12'] = [[comment('1', 30)]];
  refused['11/comments'] = 100;
  await expect(recoverComments()).rejects.toThrow('A Meta não confirmou');
  expect(await found()).toEqual(['1']);
  await db.delete(events);
  calls.length = 0;
  refused = { '11/comments': 80002 };
  await expect(recoverComments()).rejects.toThrow('A Meta não confirmou');
  expect(calls.filter(path => path.endsWith('/comments'))).toEqual(['11/comments']);
});

it('não procura fora do modo conectado nem sem conta ativa', async () => {
  await rule();
  await db.update(accounts).set({ isActive: false });
  expect(await recoverComments()).toBe(0);
  await db.update(accounts).set({ isActive: true });
  for (const mode of ['demo', 'test']) {
    vi.stubEnv('MANOCHAT_MODE', mode);
    expect(await recoverComments()).toBe(0);
    await bindNextPosts();
  }
  expect(calls).toEqual([]);
});

it('prende a regra à primeira publicação feita depois dela e responde a quem já comentou', async () => {
  const id = await rule({ mediaId: NEXT_POST, updatedAt: ago(60) });
  await rule({ primaryTerm: 'aula', mediaId: NEXT_POST, updatedAt: ago(60), isActive: false });
  await bindNextPosts();
  const media = async () => (await db.select().from(keywords).where(eq(keywords.id, id)))[0].mediaId;
  expect(await media()).toBe(NEXT_POST);
  const early = async (metaEventId: string, metaObjectId: string) => (await db.insert(events).values({ accountId: account, eventType: 'comment', status: 'pending', metaEventId, metaObjectId, fromIgUserId: 'p' + metaEventId, rawText: 'guia', rawPayload: {} }).returning())[0].id;
  await early('1', '22');
  await early('2', '11');
  expect(await settle()).toEqual({ 1: 'no_match', 2: 'no_match' });
  posts = [{ id: '33', minutes: 1 }, { id: '22', minutes: 5 }, ...posts];
  await bindNextPosts();
  expect(await media()).toBe('22');
  expect((await db.select().from(events).where(eq(events.status, 'pending'))).map(event => event.metaEventId)).toEqual(['1']);
  expect(await settle()).toEqual({ 1: 'matched_sent', 2: 'no_match' });
  expect((await db.select().from(keywords).where(eq(keywords.primaryTerm, 'aula')))[0].mediaId).toBe(NEXT_POST);
  calls.length = 0;
  await bindNextPosts();
  expect(calls).toEqual([]);
});

it('uma regra igual já presa à publicação nova não trava as outras', async () => {
  await rule({ mediaId: '22' });
  const waiting = await rule({ mediaId: NEXT_POST, updatedAt: ago(60) });
  const other = await rule({ primaryTerm: 'aula', mediaId: NEXT_POST, updatedAt: ago(60) });
  posts = [{ id: '22', minutes: 5 }];
  await bindNextPosts();
  const rows = new Map((await db.select().from(keywords)).map(row => [row.id, row.mediaId]));
  expect([rows.get(waiting), rows.get(other)]).toEqual([NEXT_POST, '22']);
});

it('atualiza a lista de publicações antes de procurar', async () => {
  await rule();
  await db.insert(igMedia).values({ id: '12', accountId: account, permalink: 'https://www.instagram.com/p/Demo12/', shortcode: 'Demo12', postedAt: ago(3000) });
  posts = [{ id: '44', minutes: 20 }, ...posts];
  comments['44'] = [[comment('novo', 10)]];
  await recoverComments();
  expect(await found()).toEqual(['novo']);
});

it('só procura com a opção ligada', async () => {
  await rule();
  comments['11'] = [[comment('1', 30)]];
  for (const off of ['', 'off']) {
    vi.stubEnv('MANOCHAT_RECOVER_COMMENTS', off);
    expect(await recoverComments()).toBe(0);
  }
  expect(calls).toEqual([]);
  vi.stubEnv('MANOCHAT_RECOVER_COMMENTS', 'sim');
  expect(() => recoveryEnabled()).toThrow('MANOCHAT_RECOVER_COMMENTS');
});

it('um caractere que o banco recusa não trava os outros comentários', async () => {
  await rule();
  comments['11'] = [[comment('1', 30, { text: 'gu\u0000ia', from: { id: 'p1', username: 'a\u0000b' } }), comment('2', 30)]];
  expect(await recoverComments()).toBe(2);
  expect((await db.select().from(events).where(eq(events.metaEventId, '1')))[0]).toMatchObject({ rawText: 'guia', fromUsername: 'ab' });
});

it('descarta a leitura se a conta foi desconectada ou trocou de acesso no meio', async () => {
  await rule();
  comments['11'] = [[comment('1', 30)]];
  for (const change of [{ isActive: false }, { igAccessToken: encrypt('outro') }]) {
    await db.update(accounts).set({ isActive: true });
    during = () => db.update(accounts).set(change);
    expect(await recoverComments()).toBe(0);
    expect(await found()).toEqual([]);
  }
});

it('um formulário aberto antes da publicação não solta a regra já presa', async () => {
  const id = await rule({ mediaId: NEXT_POST, updatedAt: ago(60) });
  posts = [{ id: '22', minutes: 5 }];
  await bindNextPosts();
  const form = { intentMode: null, primaryTerm: 'guia', variations: [], dmMessage: 'Oi de novo', replyText: null, isActive: true, fuzzyEnabled: true, buttons: [] };
  const read = async () => (await db.select().from(keywords).where(eq(keywords.id, id)))[0];
  await updateKeyword(id, { ...form, mediaId: NEXT_POST, wasWaiting: true });
  expect(await read()).toMatchObject({ mediaId: '22', dmMessage: 'Oi de novo' });
  await updateKeyword(id, { ...form, mediaId: NEXT_POST, wasWaiting: false });
  expect((await read()).mediaId).toBe(NEXT_POST);
  await updateKeyword(id, { ...form, mediaId: null, wasWaiting: true });
  expect((await read()).mediaId).toBeNull();
});

it('a ligação tardia não responde a comentários antigos nem anteriores a outra regra', async () => {
  await rule({ mediaId: NEXT_POST, updatedAt: ago(5000) });
  await rule({ primaryTerm: 'preço', updatedAt: ago(30) });
  posts = [{ id: '22', minutes: 4000 }];
  const early = (metaEventId: string, minutes: number, rawText: string) => db.insert(events).values({ accountId: account, eventType: 'comment', status: 'no_match', metaEventId, metaObjectId: '22', fromIgUserId: 'p' + metaEventId, rawText, rawPayload: {}, receivedAt: ago(minutes) });
  await early('antigo', 60 * 30, 'guia');
  await early('hoje', 60 * 3, 'guia');
  await early('outra-regra', 60 * 3, 'preço');
  await bindNextPosts();
  expect((await readHealth()).queue.stuck).toBe(0);
  expect(await settle()).toEqual({ antigo: 'no_match', hoje: 'matched_sent', 'outra-regra': 'no_match' });
});

it('a espera recua quando a Meta recusa', async () => {
  await rule({ mediaId: NEXT_POST, updatedAt: ago(60) });
  refused = { 'me/media': 80002 };
  await expect(bindNextPosts()).rejects.toThrow('A Meta não confirmou');
  calls.length = 0;
  await bindNextPosts();
  expect(calls).toEqual([]);
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now + 11 * MINUTE);
  refused = {};
  await bindNextPosts();
  expect(calls).toEqual(['me', 'me/media']);
  vi.mocked(Date.now).mockRestore();
});

it('a resposta pública fica no anúncio em que a pessoa comentou', async () => {
  await rule({ mediaId: '11', replyText: 'Te mandei na DM' });
  await db.insert(events).values({ accountId: account, eventType: 'comment', status: 'pending', metaEventId: '1', metaObjectId: '11', fromIgUserId: 'p1', rawText: 'guia', rawPayload: { field: 'comments', value: { id: '1', media: { id: '900' } } } });
  await settle();
  expect(replies).toEqual(['900/comments']);
});
