import { db, igMedia } from '@/lib/db';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { extractShortcode } from './shortcode';

export async function findMediaByUrl(accountId: string, url: string) {
  const shortcode = extractShortcode(url);
  if (!shortcode || !z.string().uuid().safeParse(accountId).success) return null;

  const [media] = await db.select({
    id: igMedia.id, permalink: igMedia.permalink, caption: igMedia.caption
  }).from(igMedia).where(and(
    eq(igMedia.accountId, accountId),
    eq(igMedia.shortcode, shortcode)
  )).limit(1);

  return media ?? null;
}
