import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { accounts, db, events, igMedia } from '@/lib/db';
import { decrypt, encrypt } from '@/lib/crypto';
import { renewTokenIfDue, subscribeAccounts, syncMedia, validateAccounts } from '@/lib/ig/maintenance';
import { GET as health } from '@/app/api/health/route';

const day = 86400000;
const ids = ['101', '202', '303'];
const refused = new Set<string>();
const calls: string[] = [];
const read = async () => new Map((await db.select().from(accounts)).map(row => [row.igUserId, row]));

// Cada credencial responde só pela própria conta, como na Meta.
const meta = vi.fn(async (input: URL | string, init?: RequestInit) => {
  const url = new URL(input);
  const token = url.searchParams.get('access_token') ?? new Headers(init?.headers).get('Authorization')!.slice(7);
  const id = token.replace(/\D/g, '');
  calls.push(url.pathname.replace('/v27.0', '') + ' ' + token);
  if (refused.has(id)) return Response.json({ error: { code: 190, message: token } }, { status: 400 });
  if (url.pathname === '/refresh_access_token') return Response.json({ access_token: 'novo-' + id, token_type: 'bearer', expires_in: 5183944 });
  if (url.pathname.endsWith('/media')) return Response.json({ data: [{ id: '9', permalink: 'https://www.instagram.com/p/DemoPost' + id + '/' }] });
  if (url.pathname.endsWith('/subscribed_apps')) return Response.json({ success: true });
  return Response.json({ user_id: id, username: 'conta_' + id });
});

beforeEach(async () => {
  vi.stubEnv('MASTER_KEY', randomBytes(32).toString('hex'));
  vi.stubEnv('MANOCHAT_MODE', 'live');
  vi.stubEnv('MANOCHAT_TOKEN_REFRESH', 'auto');
  vi.stubGlobal('fetch', meta);
  refused.clear();
  calls.length = 0;
  await db.delete(accounts);
  await db.insert(accounts).values(ids.map((igUserId, i) => ({
    igUserId, igUsername: 'conta_' + igUserId, igAccessToken: encrypt('antigo-' + igUserId), metaAppId: '1', webhookVerifyToken: 'v',
    createdAt: new Date(Date.UTC(2026, 0, i + 1)), updatedAt: new Date(Date.now() - 2 * day)
  })));
});
afterEach(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); await db.delete(accounts); });

it('renova as demais contas mesmo que a primeira falhe e informa a falha no fim', async () => {
  refused.add('101');
  await expect(renewTokenIfDue()).rejects.toThrow('A Meta não confirmou o acesso');
  const rows = await read();
  expect(ids.map(id => decrypt(rows.get(id)!.igAccessToken))).toEqual(['antigo-101', 'novo-202', 'novo-303']);
  expect(rows.get('101')!.tokenExpiresAt).toBeNull();
  refused.clear();
  expect(await renewTokenIfDue()).toBe(true);
  expect(await renewTokenIfDue()).toBe(false);
});

it('confirma cada conta por si e sincroniza a mesma publicação em todas', async () => {
  refused.add('202');
  await expect(syncMedia()).rejects.toThrow();
  const rows = await read();
  expect(ids.map(id => rows.get(id)!.validatedAt !== null)).toEqual([true, false, true]);
  const media = await db.select().from(igMedia);
  expect(media.map(m => m.accountId).sort()).toEqual([rows.get('101')!.id, rows.get('303')!.id].sort());
  expect(new Set(media.map(m => m.shortcode))).toEqual(new Set(['DemoPost101', 'DemoPost303']));
});

it('ignora contas desativadas e falha quando não há nenhuma ativa', async () => {
  await db.update(accounts).set({ isActive: false }).where(sql`ig_user_id <> '303'`);
  await subscribeAccounts();
  expect(calls).toEqual(['/me antigo-303', '/303/subscribed_apps antigo-303']);
  await db.update(accounts).set({ isActive: false });
  await expect(validateAccounts()).rejects.toThrow('Conta indisponível');
  expect(await renewTokenIfDue()).toBe(false);
});

it('acusa na saúde uma única conta vencida, sem confirmação ou com outro login, sem dizer qual', async () => {
  await db.execute(sql`create table if not exists ops_heartbeat (name text primary key, at timestamptz not null default now())`);
  await db.execute(sql`insert into ops_heartbeat values ('worker', now()) on conflict (name) do update set at = now()`);
  try {
    expect((await health()).status).toBe(503);
    await validateAccounts();
    expect((await health()).status).toBe(200);
    for (const broken of [{ tokenExpiresAt: new Date(0) }, { validatedAt: new Date(Date.now() - 91 * 60000) },
      { validatedAt: null }, { igLogin: 'unified' as const }]) {
      const before = (await read()).get('202')!;
      await db.update(accounts).set(broken).where(sql`ig_user_id = '202'`);
      const response = await health();
      expect(response.status).toBe(503);
      expect(JSON.stringify(await response.json())).not.toContain('202');
      // Uma conta desconectada de propósito deixa de contar.
      await db.update(accounts).set({ isActive: false }).where(sql`ig_user_id = '202'`);
      expect((await health()).status).toBe(200);
      await db.update(accounts).set(before).where(sql`ig_user_id = '202'`);
    }
    await db.update(accounts).set({ isActive: false });
    expect((await health()).status).toBe(503);
  } finally {
    await db.execute(sql`delete from ops_heartbeat where name = 'worker'`);
  }
});

it('acompanha a troca de nome de usuário para a API nunca mirar a conta errada', async () => {
  await db.update(accounts).set({ igUsername: 'nome_antigo' }).where(sql`ig_user_id = '101'`);
  await validateAccounts();
  expect((await read()).get('101')!.igUsername).toBe('conta_101');
});

it('não usa o acesso de uma conta desconectada durante o ciclo', async () => {
  const disconnect = (id: string) => db.update(accounts).set({ isActive: false, igAccessToken: encrypt('REVOKED') }).where(sql`ig_user_id = ${id}`);
  // 202 sai antes da vez dela. 303 sai enquanto a Meta confirma a identidade.
  meta.mockImplementationOnce(async () => { await disconnect('202'); return Response.json({ user_id: '101', username: 'conta_101' }); })
    .mockImplementationOnce(async () => Response.json({ success: true }))
    .mockImplementationOnce(async () => { await disconnect('303'); return Response.json({ user_id: '303', username: 'conta_303' }); });
  await subscribeAccounts();
  expect(calls).toEqual([]);
  expect(meta.mock.calls.slice(-3).map(([url]) => new URL(url).pathname)).toEqual(['/v27.0/me', '/v27.0/101/subscribed_apps', '/v27.0/me']);
  expect((await read()).get('303')!.validatedAt).toBeNull();
});

it('não acusa falha de envio por pedidos de uma conta desconectada de propósito', async () => {
  await db.execute(sql`create table if not exists ops_heartbeat (name text primary key, at timestamptz not null default now())`);
  await db.execute(sql`insert into ops_heartbeat values ('worker', now()) on conflict (name) do update set at = now()`);
  await validateAccounts();
  const fail = async (igUserId: string) => {
    const accountId = (await read()).get(igUserId)!.id;
    await db.insert(events).values(['1', '2', '3'].map(id => ({ accountId, eventType: 'comment', status: 'matched_failed', fromIgUserId: id,
      metaEventId: igUserId + id, rawPayload: {}, processedAt: new Date() })));
  };
  await fail('202');
  expect((await health()).status).toBe(503);
  await db.update(accounts).set({ isActive: false }).where(sql`ig_user_id = '202'`);
  expect((await health()).status).toBe(200);
  await fail('101');
  expect((await health()).status).toBe(503);
  await db.execute(sql`delete from ops_heartbeat where name = 'worker'`);
});
