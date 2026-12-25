import { describe, it, expect, beforeAll, vi } from 'vitest';
import crypto from 'node:crypto';
import { db, accounts, igMedia, keywords } from '@/lib/db';
import { encrypt } from '@/lib/crypto';

vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { email: 'admin@example.org' } })) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { resolveMedia } from '@/app/(admin)/keywords/actions';

let accountId: string;

beforeAll(async () => {
  process.env.MASTER_KEY = crypto.randomBytes(32).toString('hex');
  await db.delete(keywords); await db.delete(igMedia); await db.delete(accounts);
  const [acc] = await db.insert(accounts).values({
    igUserId: '1000001', igUsername: 'conta_exemplo',
    igAccessToken: encrypt('synthetic-value'), metaAppId: '1000002', webhookVerifyToken: 'v'
  }).returning();
  accountId = acc.id;
  await db.insert(igMedia).values({
    id: '1000003',
    accountId: acc.id,
    permalink: 'https://www.instagram.com/reel/DemoPost101/',
    shortcode: 'DemoPost101',
    mediaType: 'VIDEO',
    caption: 'Publicação de exemplo para testes locais',
    postedAt: new Date('2026-08-10T22:18:46Z')
  });
});

describe('resolveMedia', () => {
  it('resolve o link no formato /p/ mesmo com o permalink salvo em /reel/', async () => {
    const m = await resolveMedia(accountId, 'https://www.instagram.com/p/DemoPost101/');
    expect(m?.id).toBe('1000003');
    expect(m?.caption).toBe('Publicação de exemplo para testes locais');
  });

  it('resolve o link no formato /reel/', async () => {
    expect((await resolveMedia(accountId, 'https://www.instagram.com/reel/DemoPost101/'))?.id).toBe('1000003');
  });

  it('resolve com query string colada junto', async () => {
    expect((await resolveMedia(accountId, 'https://www.instagram.com/p/DemoPost101/?igsh=xyz'))?.id).toBe('1000003');
  });

  it('devolve null pra publicação que não está sincronizada', async () => {
    expect(await resolveMedia(accountId, 'https://www.instagram.com/p/DemoPost102/')).toBeNull();
  });

  it('devolve null pra link que não é publicação', async () => {
    expect(await resolveMedia(accountId, 'https://www.instagram.com/conta_exemplo/')).toBeNull();
  });
});
