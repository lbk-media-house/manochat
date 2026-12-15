import { db, accounts, igMedia } from '@/lib/db';
import { and, eq } from 'drizzle-orm';
import { extractShortcode } from './shortcode';

export async function findMediaByUrl(url: string) {
  const shortcode = extractShortcode(url);
  if (!shortcode) return null;

  const [acc] = await db.select().from(accounts).limit(1);
  if (!acc) return null;

  const [media] = await db.select({
    id: igMedia.id, permalink: igMedia.permalink, caption: igMedia.caption
  }).from(igMedia).where(and(
    eq(igMedia.accountId, acc.id),
    eq(igMedia.shortcode, shortcode)
  )).limit(1);

  return media ?? null;
}
