import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { accounts, db, events, igMedia, keywords } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { POST } from '@/app/api/webhook/meta/route';
import { processEvent } from '@/worker/handlers/process-event';
import { postCommentOnMedia, sendDmToCommenter } from '@/lib/meta/client';

vi.mock('@/lib/queue/boss', () => ({ QUEUE_PROCESS_EVENT: 'process-event', getBoss: async () => ({ send: vi.fn() }) }));
vi.mock('@/lib/meta/client', () => ({
  sendDmToCommenter: vi.fn(async () => ({ messageId: 'resposta' })), sendDmToUser: vi.fn(),
  postCommentOnMedia: vi.fn(async () => ({ commentId: '1' })), setCommentHidden: vi.fn(), MetaError: class extends Error {}
}));

const secret = 'segredo-de-teste';
const post = '1000003';
const ad = '1000004';

beforeAll(async () => {
  vi.stubEnv('MASTER_KEY', crypto.randomBytes(32).toString('hex'));
  vi.stubEnv('META_APP_SECRET', secret);
  await db.delete(accounts);
  const [{ id: accountId }] = await db.insert(accounts).values({
    igUserId: '1000001', igUsername: 'conta_exemplo', igAccessToken: encrypt('synthetic'), metaAppId: '1000002', webhookVerifyToken: 'v'
  }).returning();
  await db.insert(igMedia).values({ id: post, accountId, permalink: 'https://www.instagram.com/p/DemoPost101/', shortcode: 'DemoPost101' });
  await db.insert(keywords).values([
    { accountId, primaryTerm: 'guia', dmMessage: 'geral', fuzzyEnabled: false },
    { accountId, primaryTerm: 'guia', dmMessage: 'da publicação', replyText: 'Enviei', mediaId: post, fuzzyEnabled: false }
  ]);
});
beforeEach(async () => {
  await db.delete(events);
  vi.mocked(sendDmToCommenter).mockClear();
  vi.mocked(postCommentOnMedia).mockClear();
});
afterAll(async () => { vi.unstubAllEnvs(); await db.delete(accounts); });

async function receive(value: object) {
  const body = JSON.stringify({ object: 'instagram', entry: [{ id: '1000001', time: 1, changes: [{ field: 'comments', value: { text: 'guia', ...value } }] }] });
  const signature = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
  expect((await POST(new NextRequest('http://localhost/api/webhook/meta', { method: 'POST', body, headers: { 'x-hub-signature-256': signature } }))).status).toBe(200);
  return db.select().from(events);
}

it('registra e responde o comentário enviado pelo login unificado', async () => {
  const [event] = await receive({ comment_id: '51', from: { id: '61', username: 'visitante' }, media: { id: post } });
  expect(event).toMatchObject({ metaEventId: '51', metaObjectId: post, fromUsername: 'visitante', status: 'pending', rawPayload: {} });
  await processEvent(event.id);
  expect(sendDmToCommenter).toHaveBeenCalledWith('51', 'da publicação', 'synthetic', '1000001');
  expect(postCommentOnMedia).toHaveBeenCalledWith(post, 'Enviei', 'synthetic');
});

it('não duplica o comentário recebido nos dois formatos', async () => {
  await receive({ comment_id: '52', from: { id: '62' }, media: { id: post } });
  expect(await receive({ id: '52', from: { id: '62' }, media: { id: post } })).toHaveLength(1);
});

it('aplica ao anúncio a regra da publicação original e comenta no próprio anúncio', async () => {
  const [event] = await receive({ comment_id: '53', from: { id: '63' }, media: { id: ad, ad_id: '71', ad_title: 'Anúncio fictício', original_media_id: post } });
  expect(event).toMatchObject({ metaObjectId: post, rawPayload: { value: { ad_media_id: ad } } });
  expect(JSON.stringify(event)).not.toContain('Anúncio fictício');
  await processEvent(event.id);
  expect(sendDmToCommenter).toHaveBeenCalledWith('53', 'da publicação', 'synthetic', '1000001');
  expect(postCommentOnMedia).toHaveBeenCalledWith(ad, 'Enviei', 'synthetic');
});

it('preserva a indicação de resposta junto com a do anúncio', async () => {
  const [event] = await receive({ comment_id: '54', parent_id: '53', from: { id: '64' }, media: { id: ad, original_media_id: post } });
  expect(event.rawPayload).toEqual({ value: { parent_id: true, ad_media_id: ad } });
});
