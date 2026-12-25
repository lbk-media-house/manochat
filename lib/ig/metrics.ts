import { and, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accountDays, accounts, db, igMedia, type Account } from '@/lib/db';
import { APP_TIME_ZONE } from '@/lib/format-date';
import { GraphError, graphRequest } from './connection';
import { accountNode } from './login';

const DAY_MS = 86400000;
// ponytail: teto por conta a cada ciclo de seis horas. As antigas entram aos poucos nos ciclos seguintes.
const MEDIA_PER_CYCLE = 200;
const RATE_LIMIT = [4, 17, 32, 613, 80002];

// A Meta omite o que não tem. Um número fora do formato vale como ausente.
const count = z.number().int().nonnegative().optional().catch(undefined);
const series = z.object({
  data: z.array(z.object({ name: z.string(), values: z.array(z.object({ value: count, end_time: z.string().optional() })).default([]) }))
});

export async function readMetrics(account: Account, token: string) {
  const node = accountNode(account.igUserId);
  const profile = z.object({ followers_count: count }).parse(await graphRequest(node + '?fields=followers_count', token));
  if (profile.followers_count !== undefined) {
    const day = sql<string>`(now() at time zone ${APP_TIME_ZONE})::date`;
    await db.insert(accountDays).values({ accountId: account.id, day, followers: profile.followers_count })
      .onConflictDoUpdate({ target: [accountDays.accountId, accountDays.day], set: { followers: profile.followers_count } });
  }
  for (const { day, value } of await readDays(node, token, 'follower_count')) {
    await db.insert(accountDays).values({ accountId: account.id, day, newFollowers: value })
      .onConflictDoUpdate({ target: [accountDays.accountId, accountDays.day], set: { newFollowers: value } });
  }
  if (account.igLogin === 'unified') {
    // O total por dia só existe neste login. O que já foi observado tem prioridade.
    for (const { day, value } of await readDays(node, token, 'active_follower_count')) {
      await db.insert(accountDays).values({ accountId: account.id, day, followers: value })
        .onConflictDoUpdate({ target: [accountDays.accountId, accountDays.day], set: { followers: sql`coalesce(${accountDays.followers}, excluded.followers)` } });
    }
  }
  await readMediaMetrics(account.id, token);
}

async function readDays(node: string, token: string, metric: string) {
  const until = Math.floor(Date.now() / 1000);
  const since = until - 29 * DAY_MS / 1000;
  try {
    const body = series.parse(await graphRequest(`${node}/insights?metric=${metric}&metric_type=time_series&period=day&since=${since}&until=${until}`, token));
    return body.data.filter(item => item.name === metric).flatMap(item => item.values).flatMap(({ value, end_time }) => {
      // O valor cobre as 24 horas anteriores a end_time.
      const start = new Date(Date.parse(end_time ?? '') - DAY_MS);
      return value === undefined || Number.isNaN(start.getTime()) ? [] : [{ day: start.toISOString().slice(0, 10), value }];
    });
  } catch (error) {
    // Contas com menos de 100 seguidores não têm esta série. As demais leituras continuam.
    if (error instanceof GraphError && error.code !== 190) return [];
    throw error;
  }
}

async function readMediaMetrics(accountId: string, token: string) {
  const due = await db.select({ id: igMedia.id }).from(igMedia).where(and(eq(igMedia.accountId, accountId), or(
    isNull(igMedia.metricsAt),
    and(sql`${igMedia.postedAt} > now() - interval '30 days'`, lt(igMedia.metricsAt, sql`now() - interval '5 hours'`)),
    lt(igMedia.metricsAt, sql`now() - interval '7 days'`)
  ))).orderBy(sql`${igMedia.postedAt} desc nulls last`, desc(igMedia.id)).limit(MEDIA_PER_CYCLE);

  const save = (ids: string[], values: Partial<typeof igMedia.$inferInsert> = {}) => db.update(igMedia)
    .set({ ...values, metricsAt: new Date() }).where(and(eq(igMedia.accountId, accountId), inArray(igMedia.id, ids)));
  const failed: string[] = [];
  let refusal: GraphError | null = null;
  let read = 0;
  for (const { id } of due) {
    try {
      await save([id], await mediaInsights(id, token));
      read++;
    } catch (error) {
      if (!(error instanceof GraphError) || error.code === 190) throw error;
      if (RATE_LIMIT.includes(error.code)) break;
      if (error.code === 100) {
        // A publicação não tem métricas, como as anteriores à conta profissional.
        await save([id]);
        continue;
      }
      failed.push(id);
      refusal = error;
      // Três recusas sem nenhum acerto indicam um problema da conta, não de uma publicação.
      if (!read && failed.length === 3) break;
    }
  }
  if (read && failed.length) await save(failed);
  const denied = !read && refusal !== null && (refusal.code === 10 || (refusal.code >= 200 && refusal.code < 300));
  if (read || denied) await db.update(accounts).set({ metricsAllowed: !denied }).where(eq(accounts.id, accountId));
  if (refusal && !read && !denied) throw refusal;
}

async function mediaInsights(id: string, token: string) {
  const request = async (metrics: string[]) => {
    const body = series.parse(await graphRequest(`${encodeURIComponent(id)}/insights?metric=${metrics.join(',')}`, token));
    return Object.fromEntries(metrics.map(name => [name, body.data.find(item => item.name === name)?.values[0]?.value ?? null]));
  };
  try {
    return await request(['views', 'reach', 'saved', 'shares']);
  } catch (error) {
    // Algumas publicações recusam o pedido inteiro por causa das visualizações.
    if (error instanceof GraphError && error.code === 100) return request(['reach', 'saved', 'shares']);
    throw error;
  }
}
