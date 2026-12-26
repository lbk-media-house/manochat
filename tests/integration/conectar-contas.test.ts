import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { accounts, db, keywords, settings } from '@/lib/db';
import { decrypt, encrypt } from '@/lib/crypto';
import { connectAccounts, findAccounts, revokeToken, rotateToken, subscribe } from '@/app/(admin)/settings/actions';

const { queue, session } = vi.hoisted(() => ({ queue: vi.fn(), session: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next-auth', () => ({ getServerSession: session }));
vi.mock('@/lib/queue/boss', () => ({ QUEUE_SYNC_MEDIA: 'sync-media', getBoss: async () => ({ send: queue }) }));

const all = [{ id: '101', username: 'primeira' }, { id: '202', username: 'segunda' }, { id: '303', username: 'terceira' }];
let assigned = all;
const refused = new Set<string>();
const meta = vi.fn(async (input: URL | string) => {
  const [, , id, action] = new URL(input).pathname.split('/');
  if (action === 'subscribed_apps') return refused.has(id) ? Response.json({}, { status: 400 }) : Response.json({ success: true });
  return Response.json({ data: assigned });
});
const read = async (igUserId: string) => (await db.select().from(accounts).where(eq(accounts.igUserId, igUserId)))[0];
const subscribed = () => meta.mock.calls.map(([url]) => new URL(url).pathname).filter(path => path.endsWith('/subscribed_apps'));

beforeEach(async () => {
  vi.stubEnv('MASTER_KEY', randomBytes(32).toString('hex'));
  vi.stubEnv('MANOCHAT_MODE', 'live');
  vi.stubEnv('MANOCHAT_IG_LOGIN', 'unified');
  vi.stubGlobal('fetch', meta);
  meta.mockClear();
  queue.mockReset();
  session.mockReset().mockResolvedValue({ user: { role: 'admin' } });
  refused.clear();
  assigned = all;
  await db.delete(accounts);
  await db.insert(accounts).values({ igLogin: 'unified', igUserId: '101', igUsername: 'primeira', igAccessToken: encrypt('inicial'),
    metaAppId: '10002', webhookVerifyToken: 'verificador' });
});
afterEach(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); await db.delete(accounts); });

it('mostra as contas do token sem gravar nada e indica as já conectadas', async () => {
  expect(await findAccounts(' compartilhado ')).toEqual([
    { id: '101', username: 'primeira', connected: true },
    { id: '202', username: 'segunda', connected: false }, { id: '303', username: 'terceira', connected: false }
  ]);
  expect(await db.$count(accounts)).toBe(1);
});

it('conecta só as escolhidas, com o app da instalação, sem regras e com acesso cifrado', async () => {
  expect(await connectAccounts(' compartilhado ', ['202'])).toEqual({ connected: ['segunda'], unsubscribed: [] });
  const row = await read('202');
  expect(row).toMatchObject({ igLogin: 'unified', metaAppId: '10002', webhookVerifyToken: 'verificador', isActive: true, testVisitorIds: null });
  expect(decrypt(row.igAccessToken)).toBe('compartilhado');
  expect(row.validatedAt).toBeInstanceOf(Date);
  expect(await db.select().from(settings)).toMatchObject([{ accountId: row.id }]);
  expect(await db.$count(keywords)).toBe(0);
  expect(await read('303')).toBeUndefined();
  expect(subscribed()).toEqual(['/v27.0/202/subscribed_apps']);
  expect(queue.mock.calls.map(([name, data]) => [name, data])).toEqual([['sync-media', { accountId: row.id }]]);
});

it('mantém a conta conectada quando a inscrição falha e permite tentar de novo', async () => {
  refused.add('202');
  expect(await connectAccounts('compartilhado', ['202', '303'])).toEqual({ connected: ['segunda', 'terceira'], unsubscribed: ['segunda'] });
  const { id } = await read('202');
  expect(await subscribe(id)).toBe(false);
  refused.clear();
  expect(await subscribe(id)).toBe(true);
});

it('não toca em conta existente, mesmo desconectada, nem duplica em chamadas simultâneas', async () => {
  const before = await read('101');
  await revokeToken(before.id);
  const revoked = await read('101');
  expect(await connectAccounts('compartilhado', ['101', '202'])).toMatchObject({ connected: ['segunda'] });
  expect(await read('101')).toEqual(revoked);
  const results = await Promise.all([connectAccounts('compartilhado', ['303']), connectAccounts('compartilhado', ['303'])]);
  expect(results.flatMap(result => result?.connected)).toEqual(['terceira']);
  expect(await db.$count(accounts)).toBe(3);
});

it.each([[['999']], [['202', '999']], [[]], ['202'], [null], [[202]], [Array(501).fill('202')]])(
  'recusa uma escolha fora do token ou malformada, caso %#', async ids => {
    expect(await connectAccounts('compartilhado', ids)).toBeNull();
    expect(await db.$count(accounts)).toBe(1);
  }
);

it('não revela o motivo nem grava quando a Meta recusa o token', async () => {
  meta.mockImplementation(async () => Response.json({ error: { message: 'segredo' } }, { status: 400 }));
  for (const token of ['recusado', '', ' ', 42, null, 'x'.repeat(4097)]) {
    expect(await findAccounts(token)).toBeNull();
    expect(await connectAccounts(token, ['202'])).toBeNull();
  }
  expect(await db.$count(accounts)).toBe(1);
  meta.mockImplementation(async input => {
    const [, , id, action] = new URL(input).pathname.split('/');
    if (action === 'subscribed_apps') return refused.has(id) ? Response.json({}, { status: 400 }) : Response.json({ success: true });
    return Response.json({ data: assigned });
  });
});

it('exige sessão e o ambiente real', async () => {
  const { id } = await read('101');
  session.mockResolvedValue(null);
  await expect(findAccounts('compartilhado')).rejects.toThrow('unauthorized');
  await expect(connectAccounts('compartilhado', ['202'])).rejects.toThrow('unauthorized');
  await expect(subscribe(id)).rejects.toThrow('unauthorized');
  session.mockResolvedValue({ user: { role: 'admin' } });
  for (const mode of ['demo', 'test']) {
    vi.stubEnv('MANOCHAT_MODE', mode);
    expect(await findAccounts('compartilhado')).toBeNull();
    expect(await connectAccounts('compartilhado', ['202'])).toBeNull();
    expect(await subscribe(id)).toBe(false);
  }
  expect(meta).not.toHaveBeenCalled();
  expect(await db.$count(accounts)).toBe(1);
});

it('troca juntas as contas ativas que usavam a mesma credencial e preserva as outras', async () => {
  await connectAccounts('compartilhado', ['202', '303']);
  const [first, second, third] = await Promise.all(['101', '202', '303'].map(read));
  await db.update(accounts).set({ metricsAllowed: false });
  queue.mockClear();
  await rotateToken(second.id, 'novo');
  // Toda conta que recebeu o novo token volta a tentar as métricas.
  expect(queue.mock.calls.map(([, data]) => data.accountId).sort()).toEqual([second.id, third.id].sort());
  expect(await read('202')).toMatchObject({ metricsAllowed: null });
  expect(await Promise.all(['101', '202', '303'].map(async id => decrypt((await read(id)).igAccessToken)))).toEqual(['inicial', 'novo', 'novo']);
  await revokeToken(third.id);
  assigned = all.slice(0, 2);
  await rotateToken(first.id, 'final');
  await rotateToken(second.id, 'final');
  expect(decrypt((await read('303')).igAccessToken)).toBe('REVOKED');
  expect((await read('303')).isActive).toBe(false);
  await expect(rotateToken(third.id, 'final')).rejects.toThrow(/outra conta/);
});

it('no login direto, a troca vale só para a conta escolhida', async () => {
  vi.stubEnv('MANOCHAT_IG_LOGIN', 'instagram');
  await db.delete(accounts);
  await db.insert(accounts).values(['101', '202'].map(igUserId => ({ igUserId, igUsername: 'conta', igAccessToken: encrypt('mesmo'),
    metaAppId: '1', webhookVerifyToken: 'v' })));
  meta.mockImplementationOnce(async () => Response.json({ user_id: '101', username: 'primeira' }));
  await rotateToken((await read('101')).id, 'novo');
  expect(decrypt((await read('202')).igAccessToken)).toBe('mesmo');
});

it('respeita a desconexão feita enquanto o novo token era conferido', async () => {
  const { id } = await read('101');
  meta.mockImplementationOnce(async () => { await revokeToken(id); return Response.json({ data: assigned }); });
  await expect(rotateToken(id, 'novo')).rejects.toThrow(/mudou durante a troca/);
  expect(await read('101')).toMatchObject({ isActive: false });
  expect(decrypt((await read('101')).igAccessToken)).toBe('REVOKED');
  await rotateToken(id, 'novo');
  expect(await read('101')).toMatchObject({ isActive: true });
});

it('uma falha do banco ao conectar não sai na resposta nem no erro', async () => {
  vi.stubEnv('MASTER_KEY', 'invalida');
  expect(await connectAccounts('compartilhado', ['202'])).toBeNull();
  expect(await read('202')).toBeUndefined();
});
