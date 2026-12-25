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

/** Uma publicação ainda não lida é aceita. Já a que só existe em outra conta deixaria a regra sem efeito. */
export async function belongsToOther(accountId: string, mediaId: string | null) {
  if (!mediaId) return false;
  const owners = await db.select({ accountId: igMedia.accountId }).from(igMedia).where(eq(igMedia.id, mediaId));
  return owners.length > 0 && !owners.some(owner => owner.accountId === accountId);
}
