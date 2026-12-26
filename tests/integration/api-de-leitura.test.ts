import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { accountDays, accounts, db, events, igMedia, keywords, links, readKeys, users } from '@/lib/db';
import { createReadKey } from '@/lib/api/read-keys';
import * as results from '@/lib/results';
import { createKey, revokeKey } from '@/app/(admin)/settings/keys/actions';
import { GET } from '@/app/api/v1/[resource]/route';
import { POST } from '@/app/api/mcp/route';

let session: unknown = null;
vi.mock('next-auth', () => ({ getServerSession: async () => session }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const SECRETS = ['token-cifrado', 'verificador', 'texto-de-visitante', 'visitante.exemplo', '555001'];
let key: string, first: string, rule: string, report: string, ip = 0;

const clean = async () => { results.forgetReports(); await db.delete(readKeys); await db.delete(users); await db.delete(keywords); await db.delete(accounts); };
beforeEach(async () => {
  await clean();
  process.env.NEXTAUTH_URL = 'https://mano.example.invalid';
  ip++;
  const [a, b] = await db.insert(accounts).values(['um', 'dois'].map((name, i) => ({
    igUserId: '100' + i, igUsername: 'Conta_' + name, igAccessToken: 'token-cifrado', metaAppId: '1', webhookVerifyToken: 'verificador', isActive: i === 0, createdAt: new Date(i)
  }))).returning();
  first = a.id;
  const [r] = await db.insert(keywords).values([
    { accountId: a.id, primaryTerm: 'guia', dmMessage: 'Aqui está', reportToken: sql`gen_random_uuid()`, timesSent: 3, mediaId: 'p1' },
    { accountId: b.id, primaryTerm: 'aula', dmMessage: 'Da outra conta', mediaId: 'next' }
  ]).returning();
  rule = r.id; report = r.reportToken!;
  await db.insert(links).values({ accountId: a.id, keywordId: rule, position: 0, title: 'Abrir', url: 'https://example.org/guia' });
  await db.insert(igMedia).values(['p1', 'p2'].map((id, i) => ({
    id, accountId: a.id, permalink: 'https://www.instagram.com/p/' + id + '/', shortcode: id, postedAt: new Date(Date.now() - (i + 1) * 3600_000), views: i ? 900 : 10
  })));
  await db.insert(accountDays).values([{ accountId: a.id, day: sql`(now() at time zone 'America/Sao_Paulo')::date - 1`, followers: 100 }, { accountId: a.id, day: sql`(now() at time zone 'America/Sao_Paulo')::date`, followers: 130 }]);
  await db.insert(events).values([a, b].map(({ id }) => ({
    accountId: id, eventType: 'comment', metaEventId: 'c-' + id, metaObjectId: 'p1', fromIgUserId: '555001', fromUsername: 'visitante.exemplo',
    rawText: 'texto-de-visitante', matchedKeywordId: id === a.id ? rule : null, status: id === a.id ? 'matched_sent' : 'no_match', rawPayload: {}
  })));
  const [admin] = await db.insert(users).values({ email: 'admin@example.invalid', role: 'admin', passwordHash: 'x' }).returning();
  session = { user: admin };
  key = await createReadKey('Relatórios', 30, admin.id);
});
afterAll(clean);

const headers = (extra: Record<string, string> = {}) => ({ authorization: 'Bearer ' + key, 'x-forwarded-for': '203.0.113.' + ip, ...extra });
async function get(path: string, extra?: Record<string, string>) {
  const url = new URL('https://mano.example.invalid/api/v1/' + path);
  const response = await GET(new Request(url, { headers: headers(extra) }), { params: Promise.resolve({ resource: url.pathname.split('/').at(-1)! }) });
  return { status: response.status, headers: response.headers, body: await response.json() };
}
async function rpc(body: unknown, extra?: Record<string, string>) {
  const response = await POST(new Request('https://mano.example.invalid/api/mcp', { method: 'POST', headers: headers(extra), body: typeof body === 'string' ? body : JSON.stringify(body) }));
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}
const VERSION = '2026-07-28';
const current = (method: string, params: Record<string, unknown> = {}, extra: Record<string, string> = {}) => rpc({ jsonrpc: '2.0', id: 1, method, params: {
  _meta: { 'io.modelcontextprotocol/protocolVersion': VERSION, 'io.modelcontextprotocol/clientCapabilities': {} }, ...params
} }, { 'mcp-protocol-version': VERSION, 'mcp-method': method, ...params.name ? { 'mcp-name': String(params.name) } : {}, ...extra });

it('recusa quem não tem uma chave válida, vencida ou revogada, nos dois endereços', async () => {
  const good = key;
  for (const bad of ['', 'mano_' + 'a'.repeat(43), good.slice(0, -1), good + 'a']) {
    key = bad;
    expect((await get('accounts')).status).toBe(401);
    expect((await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).status).toBe(401);
  }
  key = good;
  expect((await get('accounts')).status).toBe(200);
  await db.update(readKeys).set({ expiresAt: new Date(Date.now() - 1000) });
  expect((await get('accounts')).status).toBe(401);
  await db.update(readKeys).set({ expiresAt: new Date(Date.now() + 60_000) });
  await revokeKey((await db.select().from(readKeys))[0].id);
  expect((await get('accounts')).status).toBe(401);
});

it('a chave de cadastro por HTTP não abre a leitura', async () => {
  process.env.MANOCHAT_API_TOKEN = 'f'.repeat(64);
  key = process.env.MANOCHAT_API_TOKEN;
  expect((await get('rules')).status).toBe(401);
});

it('guarda só o resumo da chave e registra o uso', async () => {
  const [before] = await db.select().from(readKeys);
  expect(JSON.stringify(before)).not.toContain(key.slice(5));
  expect(before.lastUsedAt).toBeNull();
  await get('accounts');
  expect((await db.select().from(readKeys))[0].lastUsedAt).not.toBeNull();
});

it('só quem está no painel cria e revoga chaves', async () => {
  const form = (days: string, name = 'Painel') => { const data = new FormData(); data.set('name', name); data.set('days', days); return data; };
  const created = await createKey(form('90'));
  expect(created.key).toMatch(/^mano_[\w-]{43}$/);
  for (const bad of [form('0'), form('3650'), form('abc'), form('30', ' '), form('30', 'x'.repeat(61))]) await expect(createKey(bad)).rejects.toThrow();
  session = null;
  await expect(createKey(form('30'))).rejects.toThrow('unauthorized');
  await expect(revokeKey((await db.select().from(readKeys))[0].id)).rejects.toThrow('unauthorized');
  expect(await db.$count(readKeys)).toBe(2);
});

it('limita as chamadas por chave, mesmo com o endereço de origem trocado', async () => {
  let last = 200;
  for (let i = 0; i < 121; i++) last = (await get('nada', { 'x-forwarded-for': '198.51.100.' + i })).status;
  expect(last).toBe(429);
});

it('quem não tem chave esgota só o próprio limite, sem barrar um leitor no mesmo endereço', async () => {
  const good = key;
  key = 'mano_' + 'a'.repeat(43);
  let last = 0;
  for (let i = 0; i < 121; i++) last = (await get('nada')).status;
  expect(last).toBe(429);
  key = good;
  expect((await get('accounts')).status).toBe(200);
});

it('muitas leituras longas deixam conexões livres para o painel', async () => {
  const slow = vi.spyOn(results, 'funnel').mockImplementation(async () => { await db.execute(sql`select pg_sleep(0.1)`); return {} as never; });
  const reading = Promise.all(Array.from({ length: 20 }, () => get('summary')));
  await vi.waitFor(() => expect(slow).toHaveBeenCalled());
  const start = Date.now();
  await db.execute(sql`select 1`);
  expect(Date.now() - start).toBeLessThan(90);
  expect(slow.mock.calls.length).toBeLessThanOrEqual(4);
  expect((await reading).every(({ status }) => status === 200)).toBe(true);
  slow.mockRestore();
  // Uma falha também passa a vez.
  for (let i = 0; i < 3; i++) expect((await get('summary?account=nada')).status).toBe(404);
  expect((await get('summary')).status).toBe(200);
});

it('nenhuma consulta revela tokens, visitantes ou o endereço do relatório', async () => {
  const all = await Promise.all(['accounts', 'summary', 'rules', 'rule?id=' + rule, 'posts'].map(path => get(path)));
  for (const { status, body, headers } of all) {
    expect(status).toBe(200);
    expect(headers.get('cache-control')).toBe('no-store');
    for (const secret of [...SECRETS, report]) expect(JSON.stringify(body)).not.toContain(secret);
  }
});

it('devolve contas, funil, regras e publicações', async () => {
  expect((await get('accounts')).body.accounts).toEqual([
    { username: 'Conta_um', active: true, followers: 130, followersChange: 30, newFollowers: null },
    { username: 'Conta_dois', active: false, followers: null, followersChange: null, newFollowers: null }
  ]);
  expect((await get('summary?days=7')).body).toMatchObject({ days: 7, received: 2, matched: 1, sent: 1 });
  expect((await get('summary?account=@conta_UM')).body).toMatchObject({ received: 1, sent: 1 });

  const { body: list } = await get('rules');
  expect(list).toMatchObject({ total: 2, page: 1, pages: 1, rules: [
    { id: rule, account: 'Conta_um', term: 'guia', scope: 'post', post: 'https://www.instagram.com/p/p1/', sent: 3 }, { term: 'aula', scope: 'next_post', post: null }] });
  expect((await get('rules?account=1001')).body.rules.map((item: { term: string }) => item.term)).toEqual(['aula']);

  const { body } = await get('rule?id=' + rule);
  expect(body).toMatchObject({ days: 30, rule: { message: 'Aqui está', buttons: [{ title: 'Abrir', url: 'https://example.org/guia' }] }, results: { total: { matched: 1, sent: 1 } } });
  expect(body.results.days).toHaveLength(30);

  const ids = async (query: string) => (await get('posts' + query)).body.posts.map((post: { id: string }) => post.id);
  expect(await ids('')).toEqual(['p1', 'p2']);
  expect(await ids('?order=views&limit=1')).toEqual(['p2']);
  expect(await ids('?account=Conta_dois')).toEqual([]);
});

it('recusa consultas inválidas sem expor o motivo interno', async () => {
  for (const path of ['summary?days=0', 'summary?days=91', 'summary?days=x', 'rule', "rule?id=' or 1=1--", 'posts?order=ig_access_token', 'posts?limit=1000', 'rules?page=-1', 'accounts?outro=1', 'accounts?account=' + 'x'.repeat(101), 'summary?account=@', 'accounts?account=%00', 'accounts?account=a%00'])
    expect((await get(path)).status, path).toBe(400);
  for (const path of ['nada', 'constructor', 'summary?account=ninguem', 'rule?id=' + first]) expect((await get(path)).status, path).toBe(404);
});

it('atende a revisão atual do MCP sem sessão', async () => {
  const discover = await current('server/discover');
  expect(discover).toMatchObject({ status: 200, body: { id: 1, result: { resultType: 'complete', capabilities: { tools: {} }, cacheScope: 'private' } } });
  expect(discover.body.result.supportedVersions[0]).toBe(VERSION);
  const { tools } = (await current('tools/list')).body.result;
  expect(tools.map((tool: { name: string }) => tool.name)).toEqual(['list_accounts', 'get_summary', 'list_rules', 'get_rule', 'list_posts']);
  for (const tool of tools) expect(tool).toMatchObject({ inputSchema: { type: 'object', additionalProperties: false }, annotations: { readOnlyHint: true, destructiveHint: false } });
  const { result } = (await current('tools/call', { name: 'get_rule', arguments: { id: rule, days: 7 } })).body;
  expect(result).toMatchObject({ resultType: 'complete', isError: false });
  expect(JSON.parse(result.content[0].text).rule.term).toBe('guia');
});

it('confere os cabeçalhos exigidos pela revisão atual', async () => {
  const codes = async (promise: ReturnType<typeof rpc>) => { const { status, body } = await promise; return [status, body.error.code]; };
  expect(await codes(current('tools/list', {}, { 'mcp-method': 'tools/call' }))).toEqual([400, -32020]);
  expect(await codes(current('tools/call', { name: 'list_rules' }, { 'mcp-name': 'list_posts' }))).toEqual([400, -32020]);
  expect(await codes(current('tools/list', {}, { 'mcp-protocol-version': '2025-11-25' }))).toEqual([400, -32020]);
  expect(await codes(current('tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': VERSION } }))).toEqual([400, -32602]);
  expect(await codes(current('initialize'))).toEqual([404, -32601]);
  const future = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2030-01-01' } } }, { 'mcp-protocol-version': '2030-01-01' });
  expect(future).toMatchObject({ status: 400, body: { error: { code: -32022, data: { requested: '2030-01-01' } } } });
  const encoded = '=?base64?' + Buffer.from('list_rules').toString('base64') + '?=';
  expect((await current('tools/call', { name: 'list_rules' }, { 'mcp-name': encoded })).status).toBe(200);
});

it('atende as revisões anteriores do MCP', async () => {
  const start = await rpc({ jsonrpc: '2.0', id: 'a', method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  expect(start.body).toMatchObject({ id: 'a', result: { protocolVersion: '2025-06-18', serverInfo: { name: 'manochat' } } });
  expect((await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1900-01-01' } })).body.result.protocolVersion).toBe('2025-11-25');
  expect(await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })).toEqual({ status: 202, body: null });
  expect((await rpc({ jsonrpc: '2.0', id: 0, method: 'ping' })).body).toEqual({ jsonrpc: '2.0', id: 0, result: {} });
  expect((await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { 'mcp-protocol-version': '2025-11-25' })).body.result.tools).toHaveLength(5);
});

it('erros de ferramenta voltam para o modelo e pedidos malformados são recusados', async () => {
  const tool = async (name: string, args?: unknown) => (await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).body;
  expect((await tool('get_rule', { id: 'x' })).result).toMatchObject({ isError: true });
  expect((await tool('get_rule', { id: first })).result).toEqual({ content: [{ type: 'text', text: 'rule_not_found' }], isError: true });
  expect((await tool('list_rules', [1])).result.isError).toBe(true);
  expect((await tool('delete_rule')).error.code).toBe(-32602);
  for (const bad of ['{', '[]', '[{"jsonrpc":"2.0","id":1,"method":"ping"}]', '{"jsonrpc":"1.0","id":1,"method":"ping"}', '{"jsonrpc":"2.0","id":{},"method":"ping"}', 'null'])
    expect((await rpc(bad)).status, bad).toBe(400);
  expect((await rpc('"' + 'x'.repeat(65 * 1024) + '"')).status).toBe(413);
});

it('recusa pedidos vindos de outro site', async () => {
  const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  expect((await rpc(list, { origin: 'https://outro.example' })).status).toBe(403);
  expect((await rpc(list, { origin: 'null' })).status).toBe(403);
  expect((await rpc(list, { origin: 'https://mano.example.invalid' })).status).toBe(200);
});
