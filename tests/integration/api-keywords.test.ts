import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { db, accounts, keywords, igMedia } from '@/lib/db';
import { eq } from 'drizzle-orm';

import { updateKeyword } from '@/app/(admin)/keywords/actions';

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'admin@example.invalid' } }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const TOKEN = 'f'.repeat(64);
let accountId: string;

beforeAll(async () => {
  await db.delete(keywords); await db.delete(igMedia); await db.delete(accounts);
  const [acc] = await db.insert(accounts).values({
    igUserId: '1000001', igUsername: 'conta_exemplo',
    igAccessToken: 'enc_placeholder', metaAppId: '1000002', webhookVerifyToken: 'v'
  }).returning();
  accountId = acc.id;
  await db.insert(igMedia).values({
    id: 'media_xyz', accountId, permalink: 'https://www.instagram.com/reel/DemoPost101/', shortcode: 'DemoPost101'
  });
});
afterAll(async () => { await db.delete(keywords); await db.delete(igMedia); await db.delete(accounts); });
beforeEach(async () => { process.env.MANOCHAT_API_TOKEN = TOKEN; await db.delete(keywords); });

async function post(body: unknown, opts: { token?: string | null; ip?: string; raw?: string } = {}) {
  const { POST } = await import('@/app/api/keywords/route');
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-forwarded-for': opts.ip ?? '203.0.113.7' };
  if (opts.token !== null) headers.authorization = `Bearer ${opts.token ?? TOKEN}`;
  return POST(new NextRequest('http://localhost/api/keywords', { method: 'POST', headers, body: opts.raw ?? JSON.stringify(body) }));
}

describe('POST /api/keywords', () => {
  it('503 quando MANOCHAT_API_TOKEN não está configurado', async () => {
    delete process.env.MANOCHAT_API_TOKEN;
    const res = await post({ primaryTerm: 'x', dmMessage: 'y' });
    expect(res.status).toBe(503);
  });
  it('401 sem token e 401 com token errado', async () => {
    expect((await post({ primaryTerm: 'x', dmMessage: 'y' }, { token: null })).status).toBe(401);
    expect((await post({ primaryTerm: 'x', dmMessage: 'y' }, { token: 'e'.repeat(64) })).status).toBe(401);
    expect(await db.select().from(keywords)).toHaveLength(0);
  });
  it('400 com corpo inválido (JSON quebrado e campo obrigatório faltando)', async () => {
    expect((await post(null, { raw: '{not json' })).status).toBe(400);
    const res = await post({ primaryTerm: 'x' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_body');
  });
  it('recusa uma lista com mais de 50 variações sem criar uma regra', async () => {
    const response = await post({ primaryTerm: 'modelo', dmMessage: 'Amostra', variations: Array(51).fill('texto') });
    expect(response.status).toBe(400);
    expect(await db.select().from(keywords).where(eq(keywords.primaryTerm, 'modelo'))).toHaveLength(0);
  });

  it('413 com payload acima de 8 KB', async () => {
    const res = await post({ primaryTerm: 'x', dmMessage: 'y'.repeat(9000) });
    expect(res.status).toBe(413);
  });
  it('a API herda a conta e não pode substituir a decisão escolhida no painel', async () => {
    const body = { primaryTerm: 'horários', dmMessage: 'Mensagem fictícia' };
    expect((await post(body)).status).toBe(201);
    const [created] = await db.select().from(keywords);
    expect(created.intentMode).toBeNull();
    await db.update(keywords).set({ intentMode: 'review' }).where(eq(keywords.id, created.id));
    expect((await post({ ...body, intentMode: 'any' })).status).toBe(400);
    expect((await post({ ...body, dmMessage: 'Outra mensagem' })).status).toBe(200);
    const [changed] = await db.select().from(keywords);
    expect(changed.intentMode).toBe('review');
  });
  it('permite escolher o modo no painel mesmo com textos no limite da API', async () => {
    const data = { primaryTerm: 'a'.repeat(200), variations: ['b'.repeat(200)], dmMessage: 'c'.repeat(4000), replyText: 'd'.repeat(2000) };
    const res = await post(data);
    expect(res.status).toBe(201);
    const { id } = await res.json();
    await updateKeyword(id, { ...data, mediaId: null, intentMode: 'review', isActive: true, fuzzyEnabled: false });
    const [row] = await db.select().from(keywords).where(eq(keywords.id, id));
    expect(row).toMatchObject({ ...data, intentMode: 'review' });
  });
  it('201 cria a palavra na conta única, normalizada', async () => {
    const res = await post({ primaryTerm: '  Teste-API ', variations: ['TesteApi'], dmMessage: 'https://example.org/x', replyText: 'ok' });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ primaryTerm: 'teste-api', created: true });
    const [row] = await db.select().from(keywords).where(eq(keywords.id, body.id));
    expect(row).toMatchObject({ accountId, primaryTerm: 'teste-api', variations: ['testeapi'], dmMessage: 'https://example.org/x', replyText: 'ok', isActive: true, fuzzyEnabled: true, mediaId: null });
  });
  it('200 na repetição: não duplica e atualiza a mensagem', async () => {
    await post({ primaryTerm: 'teste-api', dmMessage: 'v1' });
    const res = await post({ primaryTerm: 'teste-api', dmMessage: 'v2', variations: ['tapi'], isActive: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ primaryTerm: 'teste-api', created: false });
    const rows = await db.select().from(keywords);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ dmMessage: 'v2', variations: ['tapi'], isActive: false });
  });
  describe('seExistir: recusar', () => {
    const dados = {
      primaryTerm: 'revista', dmMessage: 'https://example.org/revista', seExistir: 'recusar'
    };

    it('201 para palavra nova e 200 para repetição idêntica, sem atualizar a linha', async () => {
      const criada = await post(dados);
      expect(criada.status).toBe(201);
      const corpo = await criada.json();
      expect(corpo).toMatchObject({ primaryTerm: 'revista', created: true });
      const antes = await db.select().from(keywords);

      const repetida = await post(dados);
      expect(repetida.status).toBe(200);
      expect(await repetida.json()).toMatchObject({ id: corpo.id, primaryTerm: 'revista', created: false });
      expect(await db.select().from(keywords)).toEqual(antes);
      expect(antes).toHaveLength(1);
    });

    it.each([
      { dmMessage: 'https://example.org/outro' }, { variations: ['diferente'] },
      { replyText: 'Outra resposta' }, { isActive: false }, { fuzzyEnabled: false }
    ])('409 preserva a palavra quando a configuração difere: %j', async (alteracao) => {
      expect((await post(dados)).status).toBe(201);
      const antes = await db.select().from(keywords);

      const conflito = await post({ ...dados, ...alteracao });
      expect(conflito.status).toBe(409);
      expect(await conflito.json()).toEqual({ erro: 'palavra_em_uso' });
      expect(await db.select().from(keywords)).toEqual(antes);
    });

    it('400 para valor inválido de seExistir', async () => {
      expect((await post({ ...dados, seExistir: 'sobrescrever' })).status).toBe(400);
      expect(await db.select().from(keywords)).toHaveLength(0);
    });

    it('protege a primeira gravação mesmo com pedidos simultâneos', async () => {
      const pedidos = [dados, { ...dados, dmMessage: 'https://example.org/outra' }];
      const respostas = await Promise.all(pedidos.map(d => post(d, { ip: '203.0.113.9' })));
      expect(respostas.map(res => res.status).sort()).toEqual([201, 409]);
      const vencedor = pedidos[respostas.findIndex(res => res.status === 201)];
      const linhas = await db.select().from(keywords);
      expect(linhas).toHaveLength(1);
      expect(linhas[0].dmMessage).toBe(vencedor.dmMessage);
    });
  });
  it('resolve postUrl para mediaId e mantém a global separada', async () => {
    const res = await post({ primaryTerm: 'teste-api', dmMessage: 'post', postUrl: 'https://www.instagram.com/p/DemoPost101/' });
    expect(res.status).toBe(201);
    await post({ primaryTerm: 'teste-api', dmMessage: 'global' });
    const rows = await db.select().from(keywords);
    expect(rows).toHaveLength(2);
    expect(rows.map(r => r.mediaId)).toEqual(expect.arrayContaining([null, 'media_xyz']));
  });
  it('400 quando postUrl não resolve para publicação conhecida', async () => {
    const res = await post({ primaryTerm: 'x', dmMessage: 'y', postUrl: 'https://www.instagram.com/p/DemoPost100/' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('post_not_found');
  });
  it('429 depois de 30 chamadas no minuto para o mesmo IP', async () => {
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await post({ primaryTerm: 'rl', dmMessage: 'y' }, { ip: '198.51.100.9' })).status;
    expect(last).toBe(429);
  });
});
