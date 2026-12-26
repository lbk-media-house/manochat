import { and, eq, inArray, sql } from 'drizzle-orm';
import { accounts, db, igMedia, keywords } from '@/lib/db';
import { APP_TIME_ZONE } from '@/lib/format-date';
import { parseRange, type RangeKey } from '@/lib/range';
import { fromToken } from '@/lib/token';

export const RESULT_RANGES: RangeKey[] = ['7d', '30d', '90d'];
export const resultRange = (value?: string | null) => parseRange(RESULT_RANGES.find(key => key === value) ?? '30d');

export interface Counts {
  /** Mensagens em que a regra foi reconhecida. As demais contagens são partes desta. */
  matched: number;
  sent: number;
  /** Enviadas com botões. Só nelas dá para saber se houve clique. */
  linked: number;
  clicked: number;
  /** Receberam uma etapa com botão e ainda não tocaram. */
  waiting: number;
  held: number;
  repeated: number;
  failed: number;
}
type Row = Counts & { today: string; day: string | null; type: string | null; media: string | null; by_day: number; by_origin: number };

const none: Counts = { matched: 0, sent: 0, linked: 0, clicked: 0, waiting: 0, held: 0, repeated: 0, failed: 0 };
const counts = ({ matched, sent, linked, clicked, waiting, held, repeated, failed }: Row): Counts => ({ matched, sent, linked, clicked, waiting, held, repeated, failed });

/** Resultados de uma regra nos últimos dias, contando hoje. O clique pertence ao dia em que o pedido chegou. */
export async function ruleResults(keywordId: string, days: number) {
  const today = sql`(now() at time zone ${APP_TIME_ZONE})::date`;
  const since = sql`((${today} - ${days - 1}::int)::timestamp at time zone ${APP_TIME_ZONE})`;
  const [rows, buttons] = await Promise.all([
    db.execute(sql`
      with e as (
        select (received_at at time zone ${APP_TIME_ZONE})::date as day, event_type as type, status,
          case when event_type = 'comment' then meta_object_id end as media, l.clicked
        from events
        left join lateral (select bool_or(clicks > 0) as clicked from link_sends where event_id = events.id and delivered) l on true
        where matched_keyword_id = ${keywordId} and received_at >= ${since}
      )
      select ${today}::text as today, day::text, type, media, 1 - grouping(day) as by_day, 1 - grouping(type) as by_origin,
        count(*)::int as matched,
        (count(*) filter (where status = 'matched_sent'))::int as sent,
        (count(*) filter (where clicked is not null))::int as linked,
        (count(*) filter (where clicked))::int as clicked,
        (count(*) filter (where status = 'awaiting_tap'))::int as waiting,
        (count(*) filter (where status = 'held'))::int as held,
        (count(*) filter (where status = 'deduped'))::int as repeated,
        (count(*) filter (where status in ('matched_failed', 'rate_limited')))::int as failed
      from e group by grouping sets ((), (day), (type, media))`) as unknown as Promise<Row[]>,
    // Um botão retirado aparece enquanto houver envios dele no período.
    db.execute(sql`
      select l.title, l.url, l.position, count(s.id)::int as sent, (count(s.id) filter (where s.clicks > 0))::int as clicked
      from links l left join (link_sends s join events e on e.id = s.event_id and e.received_at >= ${since}) on s.link_id = l.id and s.delivered
      where l.keyword_id = ${keywordId}
      group by l.id having l.position is not null or count(s.id) > 0
      order by l.position nulls last, l.created_at`) as unknown as Promise<{ title: string; url: string; position: number | null; sent: number; clicked: number }[]>
  ]);

  // O agrupamento geral sempre devolve uma linha, mesmo sem eventos.
  const total = rows.find(row => !row.by_day && !row.by_origin)!;
  const byDay = new Map(rows.filter(row => row.by_day).map(row => [row.day!, counts(row)]));
  const dates = Array.from({ length: days }, (_, i) => new Date(Date.parse(total.today) - (days - 1 - i) * 86400000).toISOString().slice(0, 10));

  const origins = rows.filter(row => row.by_origin).sort((a, b) => b.sent - a.sent || b.matched - a.matched);
  const media = origins.flatMap(row => row.media ?? []);
  const posts = media.length ? await db.select({ id: igMedia.id, caption: igMedia.caption, permalink: igMedia.permalink, shortcode: igMedia.shortcode })
    .from(igMedia).innerJoin(keywords, eq(keywords.accountId, igMedia.accountId)).where(and(eq(keywords.id, keywordId), inArray(igMedia.id, media))) : [];

  return {
    total: counts(total),
    days: dates.map(day => ({ day, ...(byDay.get(day) ?? none) })),
    origins: origins.map(row => {
      const post = posts.find(item => item.id === row.media);
      return { type: row.type!, caption: post?.caption ?? null, permalink: post?.permalink ?? null, shortcode: post?.shortcode ?? null, ...counts(row) };
    }),
    buttons: [...buttons]
  };
}
export type Results = Awaited<ReturnType<typeof ruleResults>>;

/** Da mensagem recebida ao clique, em uma conta ou em todas. */
export async function funnel(since: Date, accountId?: string) {
  const [row] = await db.execute(sql`
    select count(*)::int as received,
      (count(*) filter (where matched_keyword_id is not null or status in ('matched_sent', 'matched_failed', 'held', 'deduped', 'rate_limited', 'awaiting_tap')))::int as matched,
      (count(*) filter (where status = 'matched_sent'))::int as sent,
      (count(*) filter (where l.clicked is not null))::int as linked,
      (count(*) filter (where l.clicked))::int as clicked,
      (count(*) filter (where status = 'held'))::int as held,
      (count(*) filter (where decision_reason = 'forcado'))::int as released,
      (count(*) filter (where status in ('matched_failed', 'rate_limited')))::int as failed
    from events
    left join lateral (select bool_or(clicks > 0) as clicked from link_sends
      where events.status = 'matched_sent' and event_id = events.id and delivered) l on true
    where received_at >= ${since.toISOString()}::timestamptz and status <> 'self_ignored' ${accountId ? sql`and account_id = ${accountId}` : sql``}`);
  return { ...row } as unknown as Record<'received' | 'matched' | 'sent' | 'linked' | 'clicked' | 'held' | 'released' | 'failed', number>;
}

const rule = { id: keywords.id, primaryTerm: keywords.primaryTerm, reportToken: keywords.reportToken, account: accounts.igUsername };
const rules = () => db.select(rule).from(keywords).innerJoin(accounts, eq(accounts.id, keywords.accountId));

export async function findRule(id: string) {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  return (await rules().where(eq(keywords.id, id)))[0] ?? null;
}

export async function findReport(token: string) {
  const id = fromToken(token);
  return id ? (await rules().where(eq(keywords.reportToken, id)))[0] ?? null : null;
}

// O relatório é público. Visitas seguidas não repetem as consultas.
// ponytail: memória deste processo, trocar por cache no banco se o painel passar a ter várias instâncias.
const recent = new Map<string, { until: number; results: Promise<Results> }>();
export const forgetReports = () => recent.clear();

export function reportResults(keywordId: string, days: number) {
  const now = Date.now();
  for (const [key, entry] of recent) if (entry.until < now) recent.delete(key);
  const key = keywordId + days;
  const known = recent.get(key);
  if (known) return known.results;
  const results = ruleResults(keywordId, days);
  recent.set(key, { until: now + 60_000, results });
  results.catch(() => recent.delete(key));
  return results;
}
