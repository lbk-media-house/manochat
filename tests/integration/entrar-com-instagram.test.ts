import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { accounts, db, keywords, settings } from '@/lib/db';
import { decrypt, encrypt } from '@/lib/crypto';
import { logger } from '@/lib/logger';

const { queue, session, jar, SECRET } = vi.hoisted(() => ({ queue: vi.fn(), session: vi.fn(), jar: { set: vi.fn() }, SECRET: 'segredo-do-app-ficticio' }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => jar }));
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error('REDIRECT ' + to); } }));
vi.mock('next-auth', () => ({ getServerSession: session }));
vi.mock('@/lib/queue/boss', () => ({ QUEUE_SYNC_MEDIA: 'sync-media', getBoss: async () => ({ send: queue }) }));

import { startLogin } from '@/app/(admin)/settings/actions';
import { GET } from '@/app/api/instagram/callback/route';

const CALLBACK = 'https://chat.example.org/api/instagram/callback';
let owners: { id: string; username: string }[];
let refused: string[];
let exchange: () => Response;
let granted: unknown;
let during: () => Promise<unknown>;
const calls: { url: URL; init?: RequestInit }[] = [];
const meta = vi.fn(async (input: URL | string, init?: RequestInit) => {
  const url = new URL(input);
  calls.push({ url, init });
  if (url.pathname.endsWith('/access_token')) {
    if (url.searchParams.get('grant_type') === 'ig_exchange_token') return Response.json({ access_token: 'longo', token_type: 'bearer', expires_in: 5183944 });
    await during();
    return exchange();
  }
  if (url.pathname.endsWith('/subscribed_apps')) return Response.json(refused.includes(url.pathname.split('/')[2]) ? {} : { success: true });
  if (url.pathname.endsWith('/assigned_instagram_accounts')) return Response.json({ data: owners });
  return Response.json({ user_id: owners[0].id, username: owners[0].username });
});

beforeEach(async () => {
  vi.stubEnv('MASTER_KEY', randomBytes(32).toString('hex'));
  vi.stubEnv('MANOCHAT_MODE', 'live');
  vi.stubEnv('NEXTAUTH_URL', 'https://chat.example.org');
  vi.stubEnv('META_APP_SECRET', SECRET);
  vi.stubGlobal('fetch', meta);
  session.mockReset().mockResolvedValue({ user: { email: 'admin@example.org', role: 'admin' } });
  queue.mockReset();
  jar.set.mockReset();
  calls.length = 0;
  refused = [];
  granted = 'instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments';
  during = async () => {};
  await use('instagram');
});
afterEach(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); await db.delete(accounts); });

async function use(login: 'instagram' | 'unified') {
  vi.stubEnv('MANOCHAT_IG_LOGIN', login);
  vi.stubEnv('INSTAGRAM_APP_ID', login === 'instagram' ? '777' : '');
  vi.stubEnv('META_LOGIN_CONFIG_ID', login === 'unified' ? '888' : '');
  owners = [{ id: '202', username: 'segunda' }];
  exchange = () => Response.json(login === 'instagram' ? { data: [{ access_token: 'curto', user_id: '202', permissions: granted }] } : { access_token: 'unificado', token_type: 'bearer' });
  await db.delete(accounts);
  await db.insert(accounts).values({ igLogin: login, igUserId: '101', igUsername: 'primeira', igAccessToken: encrypt('inicial'), metaAppId: '10002', webhookVerifyToken: 'verificador' });
}
const read = async (igUserId: string) => (await db.select().from(accounts).where(eq(accounts.igUserId, igUserId)))[0];

async function start(accountId: string | null = null) {
  const target = await startLogin(accountId).catch((error: Error) => error.message);
  if (!target?.startsWith('REDIRECT ')) return { target, url: null, cookie: '', state: '' };
  const url = new URL(target.slice(9));
  const cookie = jar.set.mock.calls.at(-1)![1] as string;
  return { target, url, cookie, state: url.searchParams.get('state')! };
}
async function back(query: Record<string, string>, cookie?: string) {
  const response = await GET(new NextRequest(CALLBACK + '?' + new URLSearchParams(query), { headers: cookie === undefined ? {} : { cookie: 'instagram-login=' + encodeURIComponent(cookie) } }));
  const location = response.headers.get('location');
  return { status: response.status, location: location ? new URL(location) : null, clears: response.headers.get('set-cookie') ?? '' };
}

it('leva ao login direto com o App ID do Instagram, as permissões e um pedido protegido', async () => {
  const first = await start();
  expect(first.url!.origin + first.url!.pathname).toBe('https://www.instagram.com/oauth/authorize');
  expect(Object.fromEntries(first.url!.searchParams)).toEqual({ client_id: '777', redirect_uri: CALLBACK, response_type: 'code', force_reauth: 'true', state: first.state,
    scope: 'instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments,instagram_business_manage_insights' });
  expect(jar.set.mock.calls[0][0]).toBe('instagram-login');
  expect(jar.set.mock.calls[0][2]).toEqual({ httpOnly: true, secure: true, sameSite: 'lax', path: '/api/instagram/callback', maxAge: 600 });
  expect(first.cookie).not.toContain(first.state);
  expect((await start()).state).not.toBe(first.state);
});

it('leva ao login unificado com a configuração e o app da instalação', async () => {
  await use('unified');
  const { url, state } = await start();
  expect(url!.origin + url!.pathname).toBe('https://www.facebook.com/dialog/oauth');
  expect(Object.fromEntries(url!.searchParams)).toEqual({ client_id: '10002', config_id: '888', redirect_uri: CALLBACK, response_type: 'code', prompt: 'login', state });
});

it('não começa sem sessão, sem configuração ou fora do ambiente live', async () => {
  session.mockResolvedValue(null);
  expect((await start()).target).toBe('unauthorized');
  session.mockResolvedValue({ user: { email: 'admin@example.org', role: 'admin' } });
  for (const [name, value] of [['INSTAGRAM_APP_ID', ''], ['INSTAGRAM_APP_ID', '7 or 1'], ['META_APP_SECRET', ''], ['MANOCHAT_MODE', 'demo'], ['MANOCHAT_MODE', 'test']]) {
    vi.stubEnv(name, value);
    expect((await start()).url).toBeNull();
    vi.stubEnv('INSTAGRAM_APP_ID', '777'); vi.stubEnv('META_APP_SECRET', SECRET); vi.stubEnv('MANOCHAT_MODE', 'live');
  }
  expect((await start('x')).url).toBeNull();
  // Uma conta apagada ou de outro tipo de login não vira pedido para incluir uma nova.
  expect((await start(crypto.randomUUID())).url).toBeNull();
  const [other] = await db.insert(accounts).values({ igLogin: 'unified', igUserId: '909', igUsername: 'outra', igAccessToken: encrypt('x'), metaAppId: '10002', webhookVerifyToken: 'v' }).returning();
  expect((await start(other.id)).url).toBeNull();
  expect(jar.set).not.toHaveBeenCalled();
});

it('conecta a conta autorizada com o token longo e a validade informada', async () => {
  const { cookie, state } = await start();
  const done = await back({ code: 'codigo', state }, cookie);
  const row = await read('202');
  expect(done.location!.pathname).toBe('/settings');
  expect(Object.fromEntries(done.location!.searchParams)).toEqual({ account: row.id, connection: 'new' });
  expect(done.clears).toMatch(/^instagram-login=;.*Path=\/api\/instagram\/callback/);
  expect(row).toMatchObject({ igUsername: 'segunda', igLogin: 'instagram', metaAppId: '10002', webhookVerifyToken: 'verificador', isActive: true });
  expect(decrypt(row.igAccessToken)).toBe('longo');
  expect(row.tokenExpiresAt!.getTime() - Date.now()).toBeGreaterThan(59 * 86400000);
  expect(await db.$count(settings, eq(settings.accountId, row.id))).toBe(1);
  expect(await db.$count(keywords)).toBe(0);
  expect(queue.mock.calls.map(([, data]) => data)).toEqual([{ accountId: row.id }]);
  const [{ url, init }] = calls;
  expect(url.href).toBe('https://api.instagram.com/oauth/access_token');
  expect(Object.fromEntries(init!.body as URLSearchParams)).toEqual({ client_id: '777', client_secret: SECRET, grant_type: 'authorization_code', redirect_uri: CALLBACK, code: 'codigo' });
  expect(decrypt((await read('101')).igAccessToken)).toBe('inicial');
});

it('no unificado, inclui as novas, atualiza as ativas e não religa a que foi desconectada', async () => {
  await use('unified');
  await db.insert(accounts).values({ igLogin: 'unified', igUserId: '303', igUsername: 'parada', igAccessToken: encrypt('REVOKED'), metaAppId: '10002', webhookVerifyToken: 'verificador', isActive: false });
  await db.update(accounts).set({ metricsAllowed: false });
  owners = [{ id: '101', username: 'primeira_nova' }, { id: '202', username: 'segunda' }, { id: '303', username: 'parada' }];
  refused = ['202'];
  const { cookie, state } = await start();
  const { location } = await back({ code: 'codigo', state }, cookie);
  const added = await read('202');
  expect(Object.fromEntries(location!.searchParams)).toEqual({ account: added.id, connection: 'new', subscription: 'failed' });
  expect(await read('101')).toMatchObject({ igUsername: 'primeira_nova', metricsAllowed: null, tokenExpiresAt: null });
  expect(decrypt((await read('101')).igAccessToken)).toBe('unificado');
  expect(await read('303')).toMatchObject({ isActive: false });
  expect(decrypt((await read('303')).igAccessToken)).toBe('REVOKED');
  expect(calls[0].url.origin + calls[0].url.pathname).toBe('https://graph.facebook.com/v27.0/oauth/access_token');
  expect(calls.filter(call => call.url.pathname.includes('303'))).toEqual([]);

  owners = [{ id: '303', username: 'parada' }];
  const again = await start();
  const only = await back({ code: 'outro', state: again.state }, again.cookie);
  expect(only.location!.searchParams.get('connection')).toBe('inactive');
  expect((await read('303')).isActive).toBe(false);
});

it('reconecta só a conta de onde o login partiu', async () => {
  const { id } = await read('101');
  await db.update(accounts).set({ isActive: false, igAccessToken: encrypt('REVOKED'), tokenExpiresAt: new Date(0) });
  const wrong = await start(id);
  const refusedLogin = await back({ code: 'codigo', state: wrong.state }, wrong.cookie);
  expect(Object.fromEntries(refusedLogin.location!.searchParams)).toEqual({ account: id, connection: 'other' });
  expect(await db.$count(accounts)).toBe(1);
  expect((await read('101')).isActive).toBe(false);

  owners = [{ id: '101', username: 'primeira' }];
  const right = await start(id);
  const done = await back({ code: 'codigo', state: right.state }, right.cookie);
  expect(Object.fromEntries(done.location!.searchParams)).toEqual({ account: id, connection: 'ok' });
  expect(await read('101')).toMatchObject({ isActive: true });
  expect(decrypt((await read('101')).igAccessToken)).toBe('longo');
});

it('ao reconectar no unificado, não inclui outras contas da mesma autorização', async () => {
  await use('unified');
  owners = [{ id: '101', username: 'primeira' }, { id: '202', username: 'segunda' }];
  const { cookie, state } = await start((await read('101')).id);
  expect((await back({ code: 'codigo', state }, cookie)).location!.searchParams.get('connection')).toBe('ok');
  expect(await db.$count(accounts)).toBe(1);
  expect(decrypt((await read('101')).igAccessToken)).toBe('unificado');
});

it('o que mudou na conta durante o login tem precedência', async () => {
  owners = [{ id: '101', username: 'primeira' }];
  const { id } = await read('101');
  const disconnect = () => db.update(accounts).set({ isActive: false, igAccessToken: encrypt('REVOKED') });
  const beforeReturn = await start(id);
  await disconnect();
  expect((await back({ code: 'c', state: beforeReturn.state }, beforeReturn.cookie)).location!.searchParams.get('connection')).toBe('expired');
  expect(meta).not.toHaveBeenCalled();
  for (const accountId of [id, null]) {
    await db.update(accounts).set({ isActive: true, igAccessToken: encrypt('inicial') });
    during = disconnect;
    const { cookie, state } = await start(accountId);
    const { location } = await back({ code: 'c', state }, cookie);
    expect([location!.searchParams.get('connection'), location!.searchParams.get('login')]).toContain('failed');
    expect(await read('101')).toMatchObject({ isActive: false });
    expect(decrypt((await read('101')).igAccessToken)).toBe('REVOKED');
  }
  await db.update(accounts).set({ isActive: true, igAccessToken: encrypt('inicial') });
  during = () => db.update(accounts).set({ igAccessToken: encrypt('colado') });
  const { cookie, state } = await start(id);
  await back({ code: 'c', state }, cookie);
  expect(decrypt((await read('101')).igAccessToken)).toBe('colado');
});

it('reconectar uma conta só troca o token de quem dividia a credencial com ela', async () => {
  await use('unified');
  const base = { igLogin: 'unified' as const, metaAppId: '10002', webhookVerifyToken: 'verificador' };
  await db.insert(accounts).values([{ ...base, igUserId: '202', igUsername: 'propria', igAccessToken: encrypt('proprio') }, { ...base, igUserId: '303', igUsername: 'dividida', igAccessToken: encrypt('inicial') }]);
  owners = [{ id: '202', username: 'propria' }, { id: '303', username: 'dividida' }, { id: '101', username: 'primeira' }];
  refused = ['303'];
  const { id } = await read('101');
  const { cookie, state } = await start(id);
  const { location } = await back({ code: 'c', state }, cookie);
  expect(location!.searchParams.get('account')).toBe(id);
  expect(location!.searchParams.get('connection')).toBe('ok');
  expect(await Promise.all(['101', '202', '303'].map(async owner => decrypt((await read(owner)).igAccessToken)))).toEqual(['unificado', 'proprio', 'unificado']);
});

it('recusa autorização sem mensagens ou comentários e validade curta, e mantém o acesso atual', async () => {
  owners = [{ id: '101', username: 'primeira' }];
  const { id } = await read('101');
  for (granted of ['instagram_business_basic', 'instagram_business_basic,instagram_business_manage_messages', ['instagram_business_manage_comments'], '']) {
    const { cookie, state } = await start(id);
    expect((await back({ code: 'c', state }, cookie)).location!.searchParams.get('connection')).toBe('permissions');
  }
  expect(decrypt((await read('101')).igAccessToken)).toBe('inicial');
  granted = ['instagram_business_manage_comments', 'instagram_business_manage_messages'];
  const listed = await start(id);
  expect((await back({ code: 'c', state: listed.state }, listed.cookie)).location!.searchParams.get('connection')).toBe('ok');

  await use('unified');
  owners = [{ id: '101', username: 'primeira' }];
  for (const [expires_in, login] of [[3600, 'failed'], [-1, 'failed'], ['5183944', 'failed'], [0, null], [5183944, null]] as const) {
    exchange = () => Response.json({ access_token: 'unificado', expires_in });
    const { cookie, state } = await start();
    expect((await back({ code: 'c', state }, cookie)).location!.searchParams.get('login')).toBe(login);
  }
  expect((await read('101')).tokenExpiresAt).not.toBeNull();
});

it('uma volta inválida não derruba o login em andamento', async () => {
  const { cookie, state } = await start();
  expect((await back({ code: 'c', state: 'outro' }, cookie)).clears).toBe('');
  expect((await back({ code: 'c', state }, cookie)).location!.searchParams.get('connection')).toBe('new');
});

it('recusa volta sem pedido, de outra pessoa, vencida, trocada ou forjada, sem consultar a Meta', async () => {
  const { cookie, state } = await start();
  const other = await start();
  const forged = Buffer.from(JSON.stringify({ state, email: 'admin@example.org', accountId: null, until: Date.now() + 60000 })).toString('base64');
  for (const [query, sent] of [
    [{ code: 'c', state }, undefined], [{ code: 'c', state }, ''], [{ code: 'c', state }, forged], [{ code: 'c', state }, encrypt('inicial')], [{ code: 'c', state }, other.cookie],
    [{ code: 'c' }, cookie], [{ code: 'c', state: '' }, cookie], [{ code: 'c', state: state + 'x' }, cookie], [{ code: 'c', state: 'á'.repeat(43) }, cookie]
  ] as [Record<string, string>, string | undefined][]) {
    expect((await back(query, sent)).location!.search).toBe('?login=expired');
  }
  session.mockResolvedValue({ user: { email: 'outra@example.org', role: 'admin' } });
  expect((await back({ code: 'c', state }, cookie)).location!.search).toBe('?login=expired');
  session.mockResolvedValue(null);
  expect((await back({ code: 'c', state }, cookie)).location!.pathname).toBe('/login');
  session.mockResolvedValue({ user: { email: 'admin@example.org', role: 'admin' } });
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 11 * 60000 });
  expect((await back({ code: 'c', state }, cookie)).location!.search).toBe('?login=expired');
  expect(meta).not.toHaveBeenCalled();
  expect(await db.$count(accounts)).toBe(1);
});

it('explica o cancelamento e a falha sem expor código, segredo ou token', async () => {
  const log = vi.spyOn(logger, 'warn');
  const cancelled = await start();
  expect((await back({ error: 'access_denied', error_description: '<script>', state: cancelled.state }, cancelled.cookie)).location!.search).toBe('?login=cancelled');
  expect(meta).not.toHaveBeenCalled();
  const failures: (() => Response)[] = [
    () => Response.json({ error_message: 'codigo-secreto ' + SECRET }, { status: 400 }), () => new Response('curto'), () => Response.json({ data: [] }),
    () => Response.json({ access_token: 'com espaço' }), () => { throw new Error('https://api.instagram.com/?client_secret=' + SECRET); }
  ];
  for (const failure of failures) {
    exchange = failure;
    const { cookie, state } = await start();
    const { location } = await back({ code: 'codigo-secreto', state }, cookie);
    expect(location!.href).toBe('https://chat.example.org/settings/connect?login=failed');
  }
  const { cookie, state } = await start();
  for (const code of ['', 'x'.repeat(4097)]) expect((await back({ code, state }, cookie)).location!.search).toBe('?login=failed');
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/codigo-secreto|segredo-do-app|curto/);
  expect(await db.$count(accounts)).toBe(1);
});

it('não existe fora do ambiente live', async () => {
  const { cookie, state } = await start();
  for (const mode of ['demo', 'test']) {
    vi.stubEnv('MANOCHAT_MODE', mode);
    expect((await back({ code: 'c', state }, cookie)).status).toBe(404);
  }
  expect(meta).not.toHaveBeenCalled();
});
