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
const hours = (n: number) => new Date(Date.now() - n * 3600000);

let posts: { id: string; timestamp: string; like_count?: number; comments_count?: number }[];
let insights: (id: string, metrics: string[]) => Reply;
let account: (metric: string) => Reply;
let followers: number;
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
  else if (url.pathname.endsWith('/insights')) reply = insights(url.pathname.split('/')[2], metrics);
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
    ? { body: { data: [{ name: metric, values: [{ value: 12, end_time: '2026-12-02T08:00:00+0000' }, { value: 0, end_time: '2026-12-03T08:00:00+0000' }, { end_time: '2026-12-04T08:00:00+0000' }] }] } }
    : failure(100);
  await syncMedia();
  expect((await days()).slice(0, -1)).toEqual([
    { day: '2026-12-01', followers: null, newFollowers: 12 }, { day: '2026-12-02', followers: null, newFollowers: 0 }]);
  // O login direto não oferece o total por dia. Pedir retornaria erro.
  expect(calls.some(url => url.searchParams.get('metric') === 'active_follower_count')).toBe(false);
});

it('no login unificado, completa os dias passados sem trocar o que foi observado', async () => {
  vi.stubEnv('MANOCHAT_IG_LOGIN', 'unified');
  await db.delete(accounts);
  await add('101', 'unified');
  const [{ id: accountId }] = await db.select().from(accounts);
  await db.insert(accountDays).values({ accountId, day: '2026-12-02', followers: 1111 });
  account = metric => metric === 'active_follower_count'
    ? { body: { data: [{ name: metric, values: [{ value: 1100, end_time: '2026-12-02T08:00:00+0000' }, { value: 1199, end_time: '2026-12-03T08:00:00+0000' }] }] } }
    : { body: { data: [] } };
  await syncMedia();
  expect((await days()).slice(0, 2)).toEqual([
    { day: '2026-12-01', followers: 1100, newFollowers: null }, { day: '2026-12-02', followers: 1111, newFollowers: null }]);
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
