import { db, keywords as kwTable } from '@/lib/db';
import { eq, and, sql } from 'drizzle-orm';
import type { Keyword } from '@/lib/db/schema';

const REFRESH_MS = 60_000;
const cache = new Map<string, { data: Keyword[]; loadedAt: number }>();

export async function getKeywordsFor(accountId: string): Promise<Keyword[]> {
  const cached = cache.get(accountId);
  if (cached && Date.now() - cached.loadedAt < REFRESH_MS) return cached.data;
  const data = await db.select().from(kwTable)
    .where(and(eq(kwTable.accountId, accountId), eq(kwTable.isActive, true)))
    .orderBy(sql`(${kwTable.mediaId} is null)`, kwTable.createdAt, kwTable.id);
  cache.set(accountId, { data, loadedAt: Date.now() });
  return data;
}

export function keywordsForMedia(all: Keyword[], mediaId: string | null): Keyword[] {
  return all.filter(k => k.mediaId === null || (mediaId !== null && k.mediaId === mediaId));
}

export function invalidateCache(accountId?: string) {
  if (accountId) cache.delete(accountId); else cache.clear();
}
