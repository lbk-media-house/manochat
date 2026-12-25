import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, asc, eq, sql } from 'drizzle-orm';
import { accountDays, accounts, db, igMedia } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { syncMedia } from '@/lib/ig/maintenance';

type Reply = { status?: number; body: unknown };
const failure = (code: number): Reply => ({ status: 400, body: { error: { code, message: 'recusado' } } });
const values = (data: Record<string, unknown>): Reply => ({ body: { data: Object.entries(data).map(([name, value]) => ({ name, values: [{ value }] })) } });
const permalink = (n: number) => 'https://www.instagram.com/p/DemoPost' + (100 + n) + '/';
// A Meta informa o fim do dia. O dado pertence ao dia anterior.
const day = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const end = (n: number) => day(n - 1) + 'T08:00:00+0000';
const hours = (n: number) => new Date(Date.now() - n * 3600000);

let posts: { id: string; timestamp: string; like_count?: number; comments_count?: number }[];
let insights: (id: string, metrics: string[]) => Reply;
let account: (metric: string) => Reply;
let followers: number;
let during: (id: string) => Promise<unknown>;
const calls: URL[] = [];
const asked = () => calls.filter(url => /\/\d+\/insights$/.test(url.pathname) && !url.searchParams.has('period')).map(url => url.pathname.split('/')[2]);

const meta = vi.fn(async (input: URL | string, init?: RequestInit) => {
  const url = new URL(input);
  calls.push(url);
  expect(url.searchParams.has('access_token')).toBe(false);
  const owner = new Headers(init?.headers).get('Authorization')!.replace(/\D/g, '');
  const metrics = url.searchParams.get('metric')?.split(',') ?? [];
  let reply: Reply;
  if (url.pathname.endsWith('/assigned_instagram_accounts')) reply = { body: { data: [{ id: owner, username: 'conta_' + owner }] } };
  else if (url.pathname.endsWith('/media')) reply = { body: { data: posts.map((post, i) => ({ media_type: 'IMAGE', permalink: permalink(i), ...post })) } };
  else if (url.searchParams.has('period')) reply = account(metrics[0]);
  else if (url.pathname.endsWith('/insights')) {
    await during(url.pathname.split('/')[2]);
    reply = insights(url.pathname.split('/')[2], metrics);
  }
  else if (url.searchParams.get('fields') === 'followers_count') reply = { body: { followers_count: followers } };
  else reply = { body: { user_id: owner, username: 'conta_' + owner } };
  return Response.json(reply.body, { status: reply.status ?? 200 });
});

beforeEach(async () => {
  vi.stubEnv('MASTER_KEY', randomBytes(32).toString('hex'));
  vi.stubEnv('MANOCHAT_MODE', 'live');
  vi.stubGlobal('fetch', meta);
  calls.length = 0;
  followers = 1200;
  during = async () => {};
  posts = [{ id: '11', timestamp: hours(5).toISOString(), like_count: 10, comments_count: 4 }, { id: '12', timestamp: hours(30).toISOString(), comments_count: 1 }];
  insights = () => values({ views: 900, reach: 700, saved: 8, shares: 3 });
  account = () => ({ body: { data: [] } });
  await db.delete(accounts);
  await add('101');
});
afterEach(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); await db.delete(accounts); });

const add = (igUserId: string, igLogin: 'instagram' | 'unified' = 'instagram') => db.insert(accounts).values({
  igUserId, igUsername: 'conta_' + igUserId, igLogin, igAccessToken: encrypt('token-' + igUserId), metaAppId: '1', webhookVerifyToken: 'v'
});
const media = async (id: string) => (await db.select().from(igMedia).where(eq(igMedia.id, id)))[0];
const days = () => db.select({ day: accountDays.day, followers: accountDays.followers, newFollowers: accountDays.newFollowers }).from(accountDays).orderBy(asc(accountDays.day));
const allowed = async () => (await db.select().from(accounts))[0].metricsAllowed;
const today = async () => (await db.execute<{ d: string }>(sql`select (now() at time zone 'America/Sao_Paulo')::date::text d`))[0].d;

it('guarda os números de cada publicação e o total de seguidores do dia', async () => {
  await syncMedia();
  expect(await media('11')).toMatchObject({ views: 900, reach: 700, likes: 10, comments: 4, saved: 8, shares: 3 });
  // Curtidas ocultas não vêm na resposta. Ausência não é zero.
  expect(await media('12')).toMatchObject({ likes: null, comments: 1 });
  expect(await days()).toEqual([{ day: await today(), followers: 1200, newFollowers: null }]);
  expect(await allowed()).toBe(true);
  followers = 1210;
  await syncMedia();
  expect(await days()).toEqual([{ day: await today(), followers: 1210, newFollowers: null }]);
  expect(asked()).toEqual(['11', '12']);
});

it('sem a permissão, mantém seguidores, curtidas e comentários e avisa o painel', async () => {
  posts = [1, 2, 3, 4, 5].map(n => ({ id: String(n), timestamp: hours(n).toISOString(), like_count: n }));
  insights = () => failure(10);
  account = () => failure(10);
  await syncMedia();
  expect(await media('3')).toMatchObject({ likes: 3, views: null, metricsAt: null });
  expect(await days()).toHaveLength(1);
  expect(await allowed()).toBe(false);
  expect(asked()).toEqual(['1', '2', '3']);
  insights = () => values({ views: 5 });
  await syncMedia();
  expect(await media('5')).toMatchObject({ views: 5, reach: null });
  expect(await allowed()).toBe(true);
});

it('para no limite da Meta e continua de onde parou', async () => {
  insights = id => id === '12' ? failure(80002) : values({ views: 1 });
  await syncMedia();
  expect((await media('12')).metricsAt).toBeNull();
  insights = () => values({ views: 2 });
  await syncMedia();
  expect(await media('11')).toMatchObject({ views: 1 });
  expect(await media('12')).toMatchObject({ views: 2 });
});

it('não insiste em publicação sem métricas e tenta sem visualizações antes de desistir', async () => {
  insights = (id, metrics) => id === '11' ? failure(100) : metrics.includes('views') ? failure(100) : values({ reach: 40 });
  await syncMedia();
  expect(await media('11')).toMatchObject({ views: null, reach: null });
  expect(await media('12')).toMatchObject({ views: null, reach: 40 });
  calls.length = 0;
  await syncMedia();
  expect(asked()).toEqual([]);
});

it('uma falha isolada não trava as demais, e uma falha geral aparece como erro', async () => {
  insights = id => id === '11' ? failure(1) : values({ views: 7 });
  await syncMedia();
  expect((await media('11')).metricsAt).not.toBeNull();
  expect(await media('12')).toMatchObject({ views: 7 });
  await db.update(igMedia).set({ metricsAt: null });
  insights = () => failure(2);
  await expect(syncMedia()).rejects.toThrow();
  expect((await media('11')).metricsAt).toBeNull();
  expect(await media('12')).toMatchObject({ views: 7 });
});

it('relê as recentes no próximo ciclo e as antigas uma vez por semana', async () => {
  posts = [{ id: '11', timestamp: hours(24 * 10).toISOString() }, { id: '12', timestamp: hours(24 * 40).toISOString() }];
  await syncMedia();
  calls.length = 0;
  await db.update(igMedia).set({ metricsAt: hours(6) });
  await syncMedia();
  expect(asked()).toEqual(['11']);
  calls.length = 0;
  await db.update(igMedia).set({ metricsAt: hours(24 * 8) });
  await syncMedia();
  expect(asked()).toEqual(['11', '12']);
});

it('separa novos seguidores do total e não confunde os dois', async () => {
  account = metric => metric === 'follower_count'
    ? { body: { data: [{ name: metric, values: [{ value: 12, end_time: end(9) }, { value: 0, end_time: end(8) }, { end_time: end(7) }] }] } }
    : failure(100);
  await syncMedia();
  expect((await days()).slice(0, -1)).toEqual([
    { day: day(9), followers: null, newFollowers: 12 }, { day: day(8), followers: null, newFollowers: 0 }]);
  // O login direto não oferece o total por dia. Pedir retornaria erro.
  expect(calls.some(url => url.searchParams.get('metric') === 'active_follower_count')).toBe(false);
});

it('no login unificado, completa os dias passados sem trocar o que foi observado', async () => {
  vi.stubEnv('MANOCHAT_IG_LOGIN', 'unified');
  await db.delete(accounts);
  await add('101', 'unified');
  const [{ id: accountId }] = await db.select().from(accounts);
  await db.insert(accountDays).values({ accountId, day: day(8), followers: 1111 });
  account = metric => metric === 'active_follower_count'
    ? { body: { data: [{ name: metric, values: [{ value: 1100, end_time: end(9) }, { value: 1199, end_time: end(8) }] }] } }
    : { body: { data: [] } };
  await syncMedia();
  expect((await days()).slice(0, 2)).toEqual([
    { day: day(9), followers: 1100, newFollowers: null }, { day: day(8), followers: 1111, newFollowers: null }]);
  expect(calls.every(url => url.origin === 'https://graph.facebook.com')).toBe(true);
});

it('guarda a mesma publicação em colaboração para cada conta', async () => {
  await add('202');
  await syncMedia();
  const rows = await db.select({ owner: accounts.igUserId, views: igMedia.views }).from(igMedia)
    .innerJoin(accounts, eq(accounts.id, igMedia.accountId)).where(and(eq(igMedia.id, '11')));
  expect(rows.map(row => row.owner).sort()).toEqual(['101', '202']);
  expect(await days()).toHaveLength(2);
});

it('recusa números inválidos e não consulta métricas fora do ambiente live', async () => {
  insights = () => values({ views: -1, reach: '9', saved: 2.5, shares: 3 });
  await syncMedia();
  expect(await media('11')).toMatchObject({ views: null, reach: null, saved: null, shares: 3 });
  vi.stubEnv('MANOCHAT_MODE', 'test');
  await db.update(accounts).set({ testVisitorIds: [] });
  await db.update(igMedia).set({ metricsAt: null });
  calls.length = 0;
  await syncMedia();
  expect(calls.filter(url => url.pathname.endsWith('/insights') || url.searchParams.get('fields') === 'followers_count')).toEqual([]);
});

const many = (n: number, age = 1) => Array.from({ length: n }, (_, i) => ({ id: String(1000 + i), timestamp: hours(age + i / 100).toISOString() }));

it('uma pane depois do primeiro acerto não marca as demais como lidas', async () => {
  posts = many(30);
  insights = id => id === '1000' ? values({ views: 1 }) : failure(2);
  await syncMedia();
  expect(asked()).toHaveLength(11);
  expect(await db.$count(igMedia, sql`${igMedia.metricsAt} is not null`)).toBe(1);
  insights = () => values({ views: 2 });
  await syncMedia();
  expect(await db.$count(igMedia, sql`${igMedia.views} is not null`)).toBe(30);
});

it('um tempo esgotado ou uma resposta estranha não trava as publicações seguintes', async () => {
  posts = many(5);
  during = async id => { if (id === '1001') throw new DOMException('esgotado', 'TimeoutError'); };
  insights = id => id === '1002' ? { body: { data: [{ name: 'views', values: null }] } } : id === '1003' ? { body: 'texto' } : values({ views: 3 });
  account = metric => ({ body: { data: [{ name: metric, values: null }] } });
  await syncMedia();
  expect(await media('1004')).toMatchObject({ views: 3 });
  expect(await db.$count(igMedia, sql`${igMedia.metricsAt} is not null`)).toBe(5);
});

it('desconectar ou trocar o token interrompe a leitura e não altera o aviso', async () => {
  posts = many(20);
  insights = () => values({ views: 1 });
  during = async id => { if (id === '1002') await db.update(accounts).set({ igAccessToken: encrypt('outro'), isActive: false, metricsAllowed: null }); };
  await syncMedia();
  expect(asked()).toHaveLength(3);
  expect(await allowed()).toBeNull();
});

it('descarta dias fora da janela pedida', async () => {
  account = metric => ({ body: { data: [{ name: metric, values: ['0001-01-01T00:00:00Z', '9999-12-31T00:00:00Z', '+275760-09-13T00:00:00Z', 'ontem', 42, end(200), end(3)].map(end_time => ({ value: 1, end_time })) }] } });
  await syncMedia();
  expect(await days()).toEqual([{ day: day(3), followers: null, newFollowers: 1 }, { day: await today(), followers: 1200, newFollowers: null }]);
});

it('reserva parte do ciclo para o que ainda não foi lido', async () => {
  posts = [];
  const [{ id: accountId }] = await db.select().from(accounts);
  await db.insert(igMedia).values(many(260).map((post, i) => ({ accountId, id: post.id, shortcode: 'Demo' + post.id, permalink: permalink(i), postedAt: new Date(post.timestamp) })));
  for (let cycle = 0; cycle < 3; cycle++) {
    calls.length = 0;
    await syncMedia();
    expect(asked().length).toBeLessThanOrEqual(200);
    await db.update(igMedia).set({ metricsAt: hours(6) }).where(sql`${igMedia.metricsAt} is not null`);
  }
  expect(await db.$count(igMedia, sql`${igMedia.metricsAt} is null`)).toBe(0);
});
