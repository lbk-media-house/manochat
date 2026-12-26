import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { NextRequest } from 'next/server';
import { sql } from 'drizzle-orm';
import { accounts, db, settings, users } from '@/lib/db';
import { decrypt } from '@/lib/crypto';
import { readHealth } from '@/lib/health';

const { jar } = vi.hoisted(() => ({ jar: { set: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => jar }));
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error('REDIRECT ' + to); } }));
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'admin@example.org', role: 'admin' } }) }));
vi.mock('@/lib/queue/boss', () => ({ QUEUE_SYNC_MEDIA: 'sync-media', getBoss: async () => ({ send: vi.fn() }) }));

import { connectAccounts, startLogin } from '@/app/(admin)/settings/actions';
import { GET as callback } from '@/app/api/instagram/callback/route';
import { GET as verify } from '@/app/api/webhook/meta/route';

const verifier = randomBytes(32).toString('hex');
const password = randomBytes(24).toString('hex');
const setup = (mode: string) => spawnSync(process.execPath, ['--import', 'tsx', '-e', `
  global.fetch = () => { throw Error('sem rede') };
  require('./scripts/setup.ts')
`], {
  env: { NODE_ENV: 'test', DOTENV_CONFIG_PATH: '/dev/null', DATABASE_URL: process.env.DATABASE_URL, MANOCHAT_MODE: mode, MASTER_KEY: process.env.MASTER_KEY,
    META_APP_ID: '10002', IG_WEBHOOK_VERIFY_TOKEN: verifier, ADMIN_EMAIL: 'admin@example.org', ADMIN_PASSWORD: password },
  encoding: 'utf8', timeout: 12000
});
const challenge = async (token: string) => {
  const response = await verify(new NextRequest('https://chat.example.org/api/webhook/meta?' + new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': token, 'hub.challenge': '4321' })));
  return [response.status, await response.text()];
};
const owner = { user_id: '202', username: 'primeira' };

beforeEach(async () => {
  for (const [name, value] of Object.entries({
    MASTER_KEY: randomBytes(32).toString('hex'), MANOCHAT_MODE: 'live', MANOCHAT_IG_LOGIN: 'instagram', NEXTAUTH_URL: 'https://chat.example.org',
    META_APP_ID: '10002', META_APP_SECRET: 'segredo-ficticio', INSTAGRAM_APP_ID: '777', IG_WEBHOOK_VERIFY_TOKEN: verifier
  })) vi.stubEnv(name, value);
  vi.stubGlobal('fetch', vi.fn(async (input: URL | string) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/subscribed_apps')) return Response.json({ success: true });
    if (url.pathname.endsWith('/access_token')) return Response.json({ access_token: 'longo', token_type: 'bearer', expires_in: 5183944 });
    return Response.json(owner);
  }));
  jar.set.mockReset();
  await db.delete(accounts); await db.delete(users);
});
afterEach(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); await db.delete(accounts); await db.delete(users); });

it('a instalação real começa sem conta, e a homologação continua exigindo o token', async () => {
  expect(setup('test').status).toBe(1);
  expect(await db.$count(users)).toBe(0);
  // Repetir o instalador antes de conectar não muda nada.
  for (let i = 0; i < 2; i++) expect(setup('live').status).toBe(0);
  expect([await db.$count(users), await db.$count(accounts)]).toEqual([1, 0]);
});

it('confirma o webhook antes da primeira conta, só com o verificador e na instalação real', async () => {
  expect(await challenge(verifier)).toEqual([200, '4321']);
  expect((await challenge('outro'))[0]).toBe(403);
  for (const [name, value, status] of [['MANOCHAT_MODE', 'test', 403], ['MANOCHAT_MODE', 'demo', 404], ['IG_WEBHOOK_VERIFY_TOKEN', '', 403], ['IG_WEBHOOK_VERIFY_TOKEN', 'curto', 403]] as const) {
    vi.stubEnv(name, value);
    expect((await challenge(process.env.IG_WEBHOOK_VERIFY_TOKEN || verifier))[0]).toBe(status);
    vi.stubEnv('MANOCHAT_MODE', 'live'); vi.stubEnv('IG_WEBHOOK_VERIFY_TOKEN', verifier);
  }
});

it('conecta a primeira conta pelo login, com o app do ambiente', async () => {
  const target = await startLogin(null).catch((error: Error) => error.message);
  const url = new URL(target!.slice('REDIRECT '.length));
  expect(url.searchParams.get('client_id')).toBe('777');
  const cookie = jar.set.mock.calls[0][1] as string;
  const response = await callback(new NextRequest('https://chat.example.org/api/instagram/callback?' + new URLSearchParams({ code: 'codigo', state: url.searchParams.get('state')! }),
    { headers: { cookie: 'instagram-login=' + encodeURIComponent(cookie) } }));
  expect(new URL(response.headers.get('location')!).searchParams.get('connection')).toBe('new');
  const [row] = await db.select().from(accounts);
  expect(row).toMatchObject({ igUserId: '202', igLogin: 'instagram', metaAppId: '10002', webhookVerifyToken: verifier, isActive: true, testVisitorIds: null });
  expect(decrypt(row.igAccessToken)).toBe('longo');
  expect(await db.$count(settings)).toBe(1);
  // Depois da primeira conta, vale o que está no banco.
  vi.stubEnv('IG_WEBHOOK_VERIFY_TOKEN', randomBytes(32).toString('hex'));
  expect((await challenge(verifier))[0]).toBe(200);
  expect((await challenge(process.env.IG_WEBHOOK_VERIFY_TOKEN!))[0]).toBe(403);
});

it('conecta a primeira conta por token e recusa sem os dados do app', async () => {
  vi.stubEnv('META_APP_ID', '');
  await expect(startLogin(null)).rejects.toThrow('Login indisponível');
  expect(await connectAccounts('token', ['202'])).toBeNull();
  expect(await db.$count(accounts)).toBe(0);
  vi.stubEnv('META_APP_ID', '10002');
  expect(await connectAccounts('token', ['202'])).toEqual({ connected: ['primeira'], unsubscribed: [] });
  expect(await db.select().from(accounts)).toMatchObject([{ metaAppId: '10002', webhookVerifyToken: verifier }]);
});

it('a saúde aceita a espera pela primeira conta, mas não a falta de contas ativas', async () => {
  await db.execute(sql`create table if not exists ops_heartbeat (name text primary key, at timestamptz not null default now())`);
  await db.execute(sql`insert into ops_heartbeat values ('worker', now()) on conflict (name) do update set at = now()`);
  try {
    // Sem quem entre no painel, sem o app ou sem o segredo, a espera não termina nunca.
    expect((await readHealth()).ok).toBe(false);
    await db.insert(users).values({ email: 'admin@example.org', role: 'admin', passwordHash: 'x' });
    expect(await readHealth()).toMatchObject({ ok: true, waiting: true, accounts: [] });
    for (const name of ['META_APP_ID', 'META_APP_SECRET']) {
      const value = process.env[name]; vi.stubEnv(name, ''); expect(await readHealth(), name).toMatchObject({ ok: false, waiting: true }); vi.stubEnv(name, value);
    }
    for (const mode of ['test', 'demo']) { vi.stubEnv('MANOCHAT_MODE', mode); expect(await readHealth()).toMatchObject({ ok: false, waiting: false }); }
    vi.stubEnv('MANOCHAT_MODE', 'live');
    await db.insert(accounts).values({ igUserId: '101', igUsername: 'parada', igAccessToken: '', metaAppId: '1', webhookVerifyToken: 'v', isActive: false });
    expect(await readHealth()).toMatchObject({ ok: false, waiting: false, accounts: [] });
  } finally {
    await db.execute(sql`delete from ops_heartbeat where name = 'worker'`);
  }
});
