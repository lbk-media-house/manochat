import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { accounts, db, igMedia, keywords, moderatedMedia } from '@/lib/db';
import { createKeyword, resolveMedia, updateKeyword } from '@/app/(admin)/keywords/actions';
import { enableModeration, setModerationEnabled } from '@/app/(admin)/moderation/actions';
import { POST } from '@/app/api/keywords/route';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { role: 'admin' } }) }));

const token = 'f'.repeat(64);
const link = (code: string) => 'https://www.instagram.com/p/' + code + '/';
const rule = { primaryTerm: 'guia', variations: [], dmMessage: 'Mensagem', replyText: null, isActive: true, fuzzyEnabled: false, intentMode: null, mediaId: null };
let first: string;
let second: string;
let call = 0;

beforeAll(async () => {
  vi.stubEnv('MANOCHAT_API_TOKEN', token);
  await db.delete(accounts);
});
beforeEach(async () => {
  await db.delete(accounts);
  const rows = await db.insert(accounts).values([['101', 'Primeira.Conta'], ['202', 'segunda_conta']].map(([igUserId, igUsername]) => ({
    igUserId, igUsername, igAccessToken: '', metaAppId: '1', webhookVerifyToken: 'v'
  }))).returning();
  [first, second] = rows.map(row => row.id);
  // Só a colaboração aparece nas duas contas.
  await db.insert(igMedia).values([[first, 'Exclusivo01'], [first, 'Colab000001'], [second, 'Colab000001']].map(([accountId, shortcode]) => ({
    accountId, id: 'media_' + shortcode, shortcode, permalink: link(shortcode)
  })));
});
afterAll(async () => { vi.unstubAllEnvs(); await db.delete(accounts); });

async function post(body: object) {
  const response = await POST(new NextRequest('http://localhost/api/keywords', { method: 'POST', body: JSON.stringify(body),
    headers: { authorization: 'Bearer ' + token, 'x-forwarded-for': '203.0.113.' + call++ } }));
  return { status: response.status, body: await response.json() };
}

it('procura a publicação apenas na conta escolhida', async () => {
  expect((await resolveMedia(first, link('Exclusivo01')))?.id).toBe('media_Exclusivo01');
  expect(await resolveMedia(second, link('Exclusivo01'))).toBeNull();
  expect((await resolveMedia(second, link('Colab000001')))?.id).toBe('media_Colab000001');
  expect(await resolveMedia('invalido', link('Colab000001'))).toBeNull();
});

it('cria a regra na conta informada e recusa conta ausente, inválida ou desconhecida', async () => {
  await createKeyword({ ...rule, accountId: second });
  expect(await db.select().from(keywords)).toMatchObject([{ accountId: second, primaryTerm: 'guia' }]);
  for (const accountId of [undefined, '', 'invalido', randomUUID()]) {
    await expect(createKeyword({ ...rule, accountId })).rejects.toThrow();
  }
  expect(await db.$count(keywords)).toBe(1);
});

it('a edição não muda a regra de conta', async () => {
  await createKeyword({ ...rule, accountId: first });
  const [{ id }] = await db.select().from(keywords);
  await expect(updateKeyword(id, { ...rule, accountId: second })).rejects.toThrow();
  await updateKeyword(id, { ...rule, dmMessage: 'Outra' });
  expect(await db.select().from(keywords)).toMatchObject([{ accountId: first, dmMessage: 'Outra' }]);
});

it('liga e desliga a moderação da mesma publicação em uma conta por vez', async () => {
  expect((await enableModeration(second, link('Exclusivo01'))).ok).toBe(false);
  expect((await enableModeration(first, link('Colab000001'))).ok).toBe(true);
  expect((await enableModeration(second, link('Colab000001'))).ok).toBe(true);
  await setModerationEnabled(first, 'media_Colab000001', false);
  const rows = await db.select().from(moderatedMedia);
  expect(rows.find(row => row.accountId === first)?.enabled).toBe(false);
  expect(rows.find(row => row.accountId === second)?.enabled).toBe(true);
});

it('a API exige a conta quando há mais de uma, em vez de escolher', async () => {
  const body = { primaryTerm: 'guia', dmMessage: 'Mensagem' };
  expect(await post(body)).toEqual({ status: 400, body: { error: 'account_required' } });
  expect(await db.$count(keywords)).toBe(0);
  await db.delete(accounts).where(eq(accounts.id, second));
  expect((await post(body)).status).toBe(201);
  expect(await db.select().from(keywords)).toMatchObject([{ accountId: first }]);
});

it.each([['202', 201], ['segunda_conta', 201], ['@Segunda_Conta', 201], [' segunda_conta ', 201], ['outra', 400], ['', 400], [202, 400], ['a'.repeat(65), 400], ['@', 400]])(
  'a API reconhece a conta por usuário ou ID, caso %j', async (account, status) => {
    const result = await post({ primaryTerm: 'guia', dmMessage: 'Mensagem', account });
    expect(result.status).toBe(status);
    const saved = await db.select().from(keywords);
    expect(saved.map(row => row.accountId)).toEqual(status === 201 ? [second] : []);
  }
);

it('a API não usa o nome de uma conta como ID de outra', async () => {
  await db.insert(accounts).values({ igUserId: '303', igUsername: '202', igAccessToken: '', metaAppId: '1', webhookVerifyToken: 'v' });
  expect(await post({ primaryTerm: 'guia', dmMessage: 'Mensagem', account: '202' })).toEqual({ status: 400, body: { error: 'account_not_found' } });
});

it('a API recusa a publicação de outra conta e mantém a mesma palavra separada', async () => {
  const body = { primaryTerm: 'guia', dmMessage: 'Mensagem' };
  expect(await post({ ...body, account: '202', postUrl: link('Exclusivo01') })).toEqual({ status: 400, body: { error: 'post_not_found' } });
  expect((await post({ ...body, account: '101' })).body.created).toBe(true);
  expect((await post({ ...body, account: '202', seExistir: 'recusar' })).body.created).toBe(true);
  expect((await post({ ...body, account: '202', dmMessage: 'Nova' })).body.created).toBe(false);
  const rows = await db.select().from(keywords);
  expect(rows.find(row => row.accountId === first)?.dmMessage).toBe('Mensagem');
  expect(rows.find(row => row.accountId === second)?.dmMessage).toBe('Nova');
});

it('recusa uma publicação que só existe em outra conta e aceita a que ainda não foi lida', async () => {
  for (const mediaId of ['media_Exclusivo01']) {
    await expect(createKeyword({ ...rule, accountId: second, mediaId })).rejects.toThrow();
    expect(await post({ primaryTerm: 'guia', dmMessage: 'Mensagem', account: '202', mediaId })).toEqual({ status: 400, body: { error: 'post_not_found' } });
  }
  await createKeyword({ ...rule, accountId: second, mediaId: 'media_Colab000001' });
  const [{ id }] = await db.select().from(keywords);
  await expect(updateKeyword(id, { ...rule, mediaId: 'media_Exclusivo01' })).rejects.toThrow();
  await updateKeyword(id, { ...rule, mediaId: 'ainda_nao_lida' });
  expect(await db.select().from(keywords)).toMatchObject([{ accountId: second, mediaId: 'ainda_nao_lida' }]);
});
