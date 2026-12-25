import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { db, accounts, moderatedMedia, moderationActions } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { eq } from 'drizzle-orm';
import crypto from 'node:crypto';

let accountId: string;

beforeAll(async () => {
  process.env.MASTER_KEY = crypto.randomBytes(32).toString('hex');
  await db.delete(moderationActions);
  await db.delete(moderatedMedia);
  await db.delete(accounts);
  const [acc] = await db.insert(accounts).values({
    igUserId: '1000001', igUsername: 'conta_exemplo',
    igAccessToken: encrypt('synthetic-value'), metaAppId: '1000002', webhookVerifyToken: 'v'
  }).returning();
  accountId = acc.id;
});

beforeEach(async () => {
  await db.delete(moderationActions);
  await db.delete(moderatedMedia);
});

describe('moderated_media', () => {
  it('guarda a publicação ligada e vem com enabled true por padrão', async () => {
    await db.insert(moderatedMedia).values({ mediaId: 'media_1', accountId });
    const [row] = await db.select().from(moderatedMedia).where(eq(moderatedMedia.mediaId, 'media_1'));
    expect(row.enabled).toBe(true);
    expect(row.accountId).toBe(accountId);
  });

  it('conta e publicação formam a chave - reativar o mesmo post é upsert, não erro', async () => {
    await db.insert(moderatedMedia).values({ mediaId: 'media_1', accountId, enabled: false });
    await db.insert(moderatedMedia).values({ mediaId: 'media_1', accountId, enabled: true })
      .onConflictDoUpdate({ target: [moderatedMedia.accountId, moderatedMedia.mediaId], set: { enabled: true } });
    const rows = await db.select().from(moderatedMedia);
    expect(rows).toHaveLength(1);
    expect(rows[0].enabled).toBe(true);
  });
});

describe('moderation_actions', () => {
  it('guarda um ocultado com carimbo e um mantido sem carimbo', async () => {
    await db.insert(moderationActions).values([
      { accountId, mediaId: 'media_1', commentId: 'c1', fromUsername: 'alguem', commentText: 'xingamento', verdict: 'ocultado', hiddenAt: new Date() },
      { accountId, mediaId: 'media_1', commentId: 'c2', fromUsername: 'outro', commentText: 'discordo', verdict: 'mantido' }
    ]);
    const rows = await db.select().from(moderationActions).orderBy(moderationActions.commentId);
    expect(rows.map(r => r.verdict)).toEqual(['ocultado', 'mantido']);
    expect(rows[0].hiddenAt).toBeInstanceOf(Date);
    expect(rows[1].hiddenAt).toBeNull();
    expect(rows[0].undoneAt).toBeNull();
  });

  it('comment_id é único por conta - o mesmo comentário nunca vira duas linhas', async () => {
    await db.insert(moderationActions).values({ accountId, mediaId: 'm', commentId: 'c1', verdict: 'ocultado' });
    await db.insert(moderationActions).values({ accountId, mediaId: 'm', commentId: 'c1', verdict: 'mantido' })
      .onConflictDoNothing();
    const rows = await db.select().from(moderationActions);
    expect(rows).toHaveLength(1);
    expect(rows[0].verdict).toBe('ocultado');
  });

  it('nasce sem hidden_by - comentário mantido nunca foi ocultado por ninguém', async () => {
    await db.insert(moderationActions).values({ accountId, mediaId: 'm', commentId: 'c_novo', verdict: 'mantido' });
    const [row] = await db.select().from(moderationActions).where(eq(moderationActions.commentId, 'c_novo'));
    expect(row.hiddenBy).toBeNull();
  });

  it('registra hide humano sem tocar no veredito da IA', async () => {
    await db.insert(moderationActions).values({
      accountId, mediaId: 'm', commentId: 'c_humano', commentText: 'nah',
      verdict: 'mantido', hiddenAt: new Date(), hiddenBy: 'humano'
    });
    const [row] = await db.select().from(moderationActions).where(eq(moderationActions.commentId, 'c_humano'));
    expect(row.verdict).toBe('mantido');
    expect(row.hiddenBy).toBe('humano');
    expect(row.hiddenAt).toBeInstanceOf(Date);
  });

  it('apagar a conta leva as duas tabelas junto', async () => {
    await db.insert(moderatedMedia).values({ mediaId: 'media_1', accountId });
    await db.insert(moderationActions).values({ accountId, mediaId: 'media_1', commentId: 'c9', verdict: 'mantido' });
    await db.delete(accounts).where(eq(accounts.id, accountId));
    expect(await db.select().from(moderatedMedia)).toHaveLength(0);
    expect(await db.select().from(moderationActions)).toHaveLength(0);
    const [acc] = await db.insert(accounts).values({
      igUserId: '1000001', igUsername: 'conta_exemplo',
      igAccessToken: encrypt('synthetic-value'), metaAppId: '1000002', webhookVerifyToken: 'v'
    }).returning();
    accountId = acc.id;
  });
});
