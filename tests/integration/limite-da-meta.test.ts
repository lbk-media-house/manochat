import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { accounts, db, dedupSends, events, keywords } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { processEvent } from '@/worker/handlers/process-event';
import { resumeRateLimited } from '@/worker/rate-limit';

const minute = 60000;
const request = vi.fn();
let ids: string[];

beforeAll(async () => {
  vi.stubEnv('MASTER_KEY', randomBytes(32).toString('hex'));
  vi.stubEnv('MANOCHAT_MODE', 'live');
  vi.stubGlobal('fetch', request);
  await db.delete(accounts);
  const rows = await db.insert(accounts).values(['101', '202'].map(igUserId => ({
    igUserId, igUsername: 'conta', igAccessToken: encrypt('synthetic'), metaAppId: '1', webhookVerifyToken: 'v'
  }))).returning();
  ids = rows.map(row => row.id);
  await db.insert(keywords).values(ids.map(accountId => ({ accountId, primaryTerm: 'guia', dmMessage: 'Mensagem', fuzzyEnabled: false })));
});
beforeEach(async () => {
  await db.delete(events);
  await db.delete(dedupSends);
  request.mockReset();
});
afterAll(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); await db.delete(accounts); });

const limited = (code: number) => request.mockImplementation(async () => Response.json({ error: { code, message: 'limite' } }, { status: 400 }));
const add = async (values: Partial<typeof events.$inferInsert> = {}) => (await db.insert(events).values({
  accountId: ids[0], eventType: 'comment', status: 'pending', fromIgUserId: randomUUID(), metaObjectId: 'post', metaEventId: randomUUID(),
  rawText: 'guia', rawPayload: {}, ...values
}).returning())[0].id;
const read = async (id: string) => (await db.select().from(events).where(eq(events.id, id)))[0];
const ago = (minutes: number) => new Date(Date.now() - minutes * minute);

it.each([4, 17, 32, 613, 80002, 80006])('guarda o pedido recusado com o código %i sem interromper os próximos da fila', async code => {
  limited(code);
  const id = await add();
  await processEvent(id);
  expect(await read(id)).toMatchObject({ status: 'rate_limited', dmSentAt: null });
  expect(await db.$count(dedupSends)).toBe(0);
});

it('espera 15 minutos, tenta de novo e envia uma única vez', async () => {
  limited(80002);
  const id = await add();
  await processEvent(id);
  expect(await resumeRateLimited()).toBe(0);
  await db.update(events).set({ processedAt: ago(16) }).where(eq(events.id, id));
  expect(await resumeRateLimited()).toBe(1);
  expect(await read(id)).toMatchObject({ status: 'pending', processedAt: null });
  request.mockImplementation(async () => Response.json({ message_id: 'enviada' }));
  await processEvent(id);
  await processEvent(id);
  expect((await read(id)).status).toBe('matched_sent');
  expect(await resumeRateLimited()).toBe(0);
  expect(await db.$count(dedupSends)).toBe(1);
});

it('não chama a Meta durante a pausa nem deixa pedidos novos prolongarem a espera', async () => {
  const refusedAt = ago(10);
  await add({ status: 'rate_limited', processedAt: refusedAt });
  const [rule] = await db.select().from(keywords).where(eq(keywords.accountId, ids[0]));
  const id = await add({ forceRequested: true, matchedKeywordId: rule.id });
  await processEvent(id);
  expect(request).not.toHaveBeenCalled();
  expect(await read(id)).toMatchObject({ status: 'rate_limited', processedAt: refusedAt, forceRequested: true });
});

it('segura todos os pedidos da conta enquanto o limite é recente e libera a outra conta', async () => {
  const old = await add({ status: 'rate_limited', processedAt: ago(40) });
  await add({ status: 'rate_limited', processedAt: ago(2) });
  const other = await add({ accountId: ids[1], status: 'rate_limited', processedAt: ago(20) });
  expect(await resumeRateLimited()).toBe(1);
  expect((await read(old)).status).toBe('rate_limited');
  expect((await read(other)).status).toBe('pending');
});

it('desiste depois de 24 horas e preserva a liberação feita por uma pessoa', async () => {
  const expired = await add({ status: 'rate_limited', receivedAt: ago(24 * 60 + 1), processedAt: ago(60) });
  const released = await add({ status: 'rate_limited', processedAt: ago(60), forceRequested: true });
  expect(await resumeRateLimited()).toBe(1);
  expect((await read(expired)).status).toBe('rate_limited');
  expect(await read(released)).toMatchObject({ status: 'pending', forceRequested: true });
});

it('uma recusa por outro motivo continua sendo falha', async () => {
  limited(10);
  const id = await add();
  await processEvent(id);
  expect((await read(id)).status).toBe('matched_failed');
});
