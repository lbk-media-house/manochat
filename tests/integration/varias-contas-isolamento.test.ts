import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { accounts, db, events, igMedia, keywords, moderatedMedia, moderationActions } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { processEvent } from '@/worker/handlers/process-event';
import { sendDmToCommenter, setCommentHidden } from '@/lib/meta/client';
import { moderateComment } from '@/lib/llm/moderator';

vi.mock('@/lib/meta/client', () => ({
  sendDmToCommenter: vi.fn(async () => ({ messageId: 'resposta' })), sendDmToUser: vi.fn(),
  postCommentOnMedia: vi.fn(), setCommentHidden: vi.fn(async () => undefined), MetaError: class extends Error {}
}));
vi.mock('@/lib/llm/moderator', () => ({ moderateComment: vi.fn(async () => 'ocultar') }));

// Uma publicação em colaboração pode chegar às duas contas com os mesmos IDs.
const media = '1000003';
const comment = '1000004';
let first: string;
let second: string;

beforeAll(async () => {
  vi.stubEnv('MASTER_KEY', randomBytes(32).toString('hex'));
  await db.delete(accounts);
  const rows = await db.insert(accounts).values(['101', '202'].map(igUserId => ({
    igUserId, igUsername: 'conta_' + igUserId, igAccessToken: encrypt('token-' + igUserId), metaAppId: '1', webhookVerifyToken: 'v'
  }))).returning();
  [first, second] = rows.map(row => row.id);
  for (const accountId of [first, second]) {
    await db.insert(igMedia).values({ id: media, accountId, permalink: 'https://www.instagram.com/p/DemoPost101/', shortcode: 'DemoPost101', caption: accountId });
    await db.insert(keywords).values({ accountId, primaryTerm: 'guia', dmMessage: accountId, fuzzyEnabled: false });
  }
});
beforeEach(async () => {
  await db.delete(events);
  await db.delete(moderationActions);
  await db.delete(moderatedMedia);
  vi.mocked(moderateComment).mockClear();
  vi.mocked(setCommentHidden).mockClear();
  vi.mocked(sendDmToCommenter).mockClear();
});
afterAll(async () => { vi.unstubAllEnvs(); await db.delete(accounts); });

async function receive(accountId: string) {
  const [event] = await db.insert(events).values({
    accountId, eventType: 'comment', status: 'pending', fromIgUserId: '42', metaObjectId: media,
    metaEventId: comment, rawText: 'guia', rawPayload: {}
  }).returning();
  await processEvent(event.id);
  return (await db.select().from(events).where(eq(events.id, event.id)))[0];
}

it('modera só na conta que escolheu a publicação e responde com a regra e o acesso de cada uma', async () => {
  await db.insert(moderatedMedia).values({ accountId: first, mediaId: media });
  expect((await receive(first)).status).toBe('moderated');
  expect(setCommentHidden).toHaveBeenCalledWith(comment, true, 'token-101');
  expect((await receive(second)).status).toBe('matched_sent');
  expect(moderateComment).toHaveBeenCalledTimes(1);
  expect(sendDmToCommenter).toHaveBeenCalledTimes(1);
  expect(sendDmToCommenter).toHaveBeenCalledWith(comment, second, 'token-202', '202', []);
});

it('guarda a decisão, o estado e a legenda de cada conta para o mesmo comentário', async () => {
  await db.insert(moderatedMedia).values([{ accountId: first, mediaId: media }, { accountId: second, mediaId: media }]);
  await receive(first);
  vi.mocked(moderateComment).mockResolvedValueOnce('manter');
  await receive(second);
  expect(vi.mocked(moderateComment).mock.calls.map(([input]) => input.caption)).toEqual([first, second]);
  const actions = await db.select().from(moderationActions);
  expect(actions.find(a => a.accountId === first)).toMatchObject({ verdict: 'ocultado', hiddenBy: 'ia' });
  expect(actions.find(a => a.accountId === second)).toMatchObject({ verdict: 'mantido', hiddenAt: null });
});

it.each([{ fromIgUserId: '101' }, { fromIgUserId: '42', fromUsername: 'Conta_101' }])('não responde a outra conta da mesma instalação, caso %#', async author => {
  const [event] = await db.insert(events).values({
    accountId: second, eventType: 'comment', status: 'pending', metaObjectId: media, metaEventId: comment, rawText: 'guia', rawPayload: {}, ...author
  }).returning();
  await processEvent(event.id);
  expect((await db.select().from(events).where(eq(events.id, event.id)))[0].status).toBe('self_ignored');
  expect(sendDmToCommenter).not.toHaveBeenCalled();
});
