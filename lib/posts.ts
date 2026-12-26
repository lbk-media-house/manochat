import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { accounts, db, events, igMedia } from '@/lib/db';

const sent = sql<number>`(select count(*) from ${events} e where e.account_id = ${igMedia.accountId} and e.meta_object_id = ${igMedia.id}
  and e.event_type = 'comment' and e.status = 'matched_sent')::int`;
const order = { views: igMedia.views, reach: igMedia.reach, likes: igMedia.likes, comments: igMedia.comments, saved: igMedia.saved, shares: igMedia.shares, sent };
export type PostOrder = keyof typeof order;
export const POST_ORDERS = Object.keys(order) as PostOrder[];

const published = (accountIds: string[], since: Date) => and(inArray(igMedia.accountId, accountIds), gte(igMedia.postedAt, since));

export async function postTotals(accountIds: string[], since: Date) {
  const [totals] = await db.select({
    posts: sql<number>`count(*)::int`,
    read: sql<number>`count(${igMedia.metricsAt})::int`,
    views: sql<number | null>`sum(${igMedia.views})::float8`,
    interactions: sql<number | null>`sum(case when num_nonnulls(${igMedia.likes}, ${igMedia.comments}, ${igMedia.saved}, ${igMedia.shares}) > 0
      then coalesce(${igMedia.likes}, 0) + coalesce(${igMedia.comments}, 0) + coalesce(${igMedia.saved}, 0) + coalesce(${igMedia.shares}, 0) end)::float8`,
    sent: sql<number>`coalesce(sum(${sent}), 0)::int`
  }).from(igMedia).where(published(accountIds, since));
  return totals;
}

/** Publicações do período com as métricas. Sem ordem escolhida, das mais novas às mais antigas. */
export const listPosts = (accountIds: string[], since: Date, sort: PostOrder | null, limit: number, offset = 0) => db.select({
  accountId: igMedia.accountId, account: accounts.igUsername, id: igMedia.id, permalink: igMedia.permalink, shortcode: igMedia.shortcode,
  caption: igMedia.caption, postedAt: igMedia.postedAt, views: igMedia.views, reach: igMedia.reach, likes: igMedia.likes,
  comments: igMedia.comments, saved: igMedia.saved, shares: igMedia.shares, sent
}).from(igMedia).innerJoin(accounts, eq(accounts.id, igMedia.accountId)).where(published(accountIds, since))
  .orderBy(...(sort ? [sql`${order[sort]} desc nulls last`] : []), sql`${igMedia.postedAt} desc`, igMedia.accountId, igMedia.id)
  .limit(limit).offset(offset);
