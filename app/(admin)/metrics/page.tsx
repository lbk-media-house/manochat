import Link from 'next/link';
import { and, asc, eq, gte, inArray, sql } from 'drizzle-orm';
import { ArrowDown, ChartLine, Eye, Heart, Images, Send, Users } from 'lucide-react';
import { accountDays, accounts, db, events, igMedia } from '@/lib/db';
import { selectedAccount } from '@/lib/accounts';
import { APP_TIME_ZONE, formatDate } from '@/lib/format-date';
import { combine, shortDay, summarizeDays } from '@/lib/metrics-summary';
import { parseRange, type RangeKey } from '@/lib/range';
import { DayChart } from '@/components/day-chart';
import { RangeSelector } from '@/components/range-selector';
import { StatCard } from '@/components/stat-card';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;
const RANGES: RangeKey[] = ['7d', '30d', '90d'];
const sent = sql<number>`(select count(*) from ${events} e where e.account_id = ${igMedia.accountId} and e.meta_object_id = ${igMedia.id}
  and e.event_type = 'comment' and e.status = 'matched_sent')::int`;
const columns = {
  views: { label: 'Visualizações', order: igMedia.views },
  reach: { label: 'Alcance', order: igMedia.reach },
  likes: { label: 'Curtidas', order: igMedia.likes },
  comments: { label: 'Comentários', order: igMedia.comments },
  saved: { label: 'Salvos', order: igMedia.saved },
  shares: { label: 'Compart.', order: igMedia.shares },
  sent: { label: 'DMs', order: sent }
};
type Column = keyof typeof columns;
const isColumn = (value: string | undefined): value is Column => value !== undefined && Object.hasOwn(columns, value);

const number = (value: number | null) => value === null ? '-' : value.toLocaleString('pt-BR');
const compact = (value: number | null) => value === null || value < 100_000 ? number(value)
  : value.toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const signed = (value: number) => value.toLocaleString('pt-BR', { signDisplay: 'exceptZero' });

export default async function MetricsPage({ searchParams }: { searchParams: Promise<{ range?: string; sort?: string; page?: string }> }) {
  if (process.env.MANOCHAT_MODE === 'test') {
    return <p>As métricas do Instagram ficam desativadas nesta instalação de teste.</p>;
  }
  const params = await searchParams;
  const range = parseRange(RANGES.find(key => key === params.range) ?? '30d');
  const sort = isColumn(params.sort) ? params.sort : null;
  const { list, selected, showAccount } = await selectedAccount();
  const shown = selected ? [selected] : list;
  const ids = shown.map(account => account.id);

  const published = and(inArray(igMedia.accountId, ids), gte(igMedia.postedAt, range.since));
  const [totals] = await db.select({
    posts: sql<number>`count(*)::int`,
    read: sql<number>`count(${igMedia.metricsAt})::int`,
    views: sql<number | null>`sum(${igMedia.views})::float8`,
    interactions: sql<number | null>`sum(case when num_nonnulls(${igMedia.likes}, ${igMedia.comments}, ${igMedia.saved}, ${igMedia.shares}) > 0
      then coalesce(${igMedia.likes}, 0) + coalesce(${igMedia.comments}, 0) + coalesce(${igMedia.saved}, 0) + coalesce(${igMedia.shares}, 0) end)::float8`,
    sent: sql<number>`coalesce(sum(${sent}), 0)::int`
  }).from(igMedia).where(published);

  const pages = Math.max(1, Math.ceil(totals.posts / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, parseInt(params.page ?? '1') || 1));
  const posts = await db.select({
    accountId: igMedia.accountId, account: accounts.igUsername, id: igMedia.id, permalink: igMedia.permalink, shortcode: igMedia.shortcode,
    caption: igMedia.caption, postedAt: igMedia.postedAt, views: igMedia.views, reach: igMedia.reach, likes: igMedia.likes,
    comments: igMedia.comments, saved: igMedia.saved, shares: igMedia.shares, sent
  }).from(igMedia).innerJoin(accounts, eq(accounts.id, igMedia.accountId)).where(published)
    .orderBy(...(sort ? [sql`${columns[sort].order} desc nulls last`] : []), sql`${igMedia.postedAt} desc`, igMedia.accountId, igMedia.id)
    .limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE);

  const days = await db.select().from(accountDays).where(and(inArray(accountDays.accountId, ids),
    gte(accountDays.day, sql`(${range.since.toISOString()}::timestamptz at time zone ${APP_TIME_ZONE})::date`))).orderBy(asc(accountDays.day));
  const summaries = shown.map(account => ({ ...account, ...summarizeDays(days.filter(day => day.accountId === account.id)) }));
  const audience = combine(summaries);
  const single = summaries.length === 1 ? summaries[0] : null;

  const denied = await db.select({ id: accounts.id, igUsername: accounts.igUsername, igLogin: accounts.igLogin }).from(accounts)
    .where(and(inArray(accounts.id, ids), eq(accounts.metricsAllowed, false), eq(accounts.isActive, true)));

  const href = (next: { sort?: string; page?: number }) => {
    const query = new URLSearchParams();
    if (range.key !== '30d') query.set('range', range.key);
    if (next.sort) query.set('sort', next.sort);
    if (next.page && next.page > 1) query.set('page', String(next.page));
    return query.size ? '/metrics?' + query : '/metrics';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-semibold"><ChartLine className="size-5 text-muted-foreground" /> Métricas</h1>
        <RangeSelector active={range.key} basePath="/metrics" keys={RANGES} initial="30d" extraParams={{ sort: sort ?? undefined }} />
      </div>

      {denied.map(account => (
        <Card key={account.id} role="alert" className="gap-2 p-5 text-sm">
          <h2 className="font-medium">O token de @{account.igUsername} não tem acesso às métricas</h2>
          <p className="text-muted-foreground">
            Seguidores, curtidas e comentários continuam disponíveis. Para ver os outros números, inclua a permissão{' '}
            <code>{account.igLogin === 'unified' ? 'instagram_manage_insights' : 'instagram_business_manage_insights'}</code> no app da Meta,
            gere outro token e troque em <Link href={'/settings?account=' + account.id} className="underline">Configurações</Link>.
          </p>
        </Card>
      ))}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Seguidores" value={compact(audience.followers)} Icon={Users}
          hint={audience.change === null ? undefined : signed(audience.change) + (single?.since ? ' desde ' + shortDay(single.since) : ' no período')} />
        <StatCard label="Publicações" value={compact(totals.posts)} Icon={Images}
          hint={totals.read < totals.posts ? `${number(totals.read)} já lidas` : undefined} />
        <StatCard label="Visualizações" value={compact(totals.views)} Icon={Eye} />
        <StatCard label="Interações" value={compact(totals.interactions)} Icon={Heart} />
        <StatCard label="DMs enviadas" value={compact(totals.sent)} Icon={Send} />
      </div>

      <Card className="gap-4 p-5">
        <div className="space-y-1">
          <h2 className="font-medium">Seguidores</h2>
          {single && single.newFollowers !== null && (
            <p className="text-sm text-muted-foreground">
              Novos seguidores em {single.gainDays === 1 ? '1 dia' : number(single.gainDays) + ' dias'} com dados: {number(single.newFollowers)}. A Meta não desconta quem saiu.
            </p>
          )}
        </div>
        {single
          ? <DayChart key={single.id + range.key} name="Seguidores por dia" days={days.map(({ day, followers, newFollowers }) => ({ day, values: [followers, newFollowers] }))}
              measures={[{ label: 'Seguidores', unit: 'seguidores', color: 'var(--chart-2)' }, { label: 'Novos no dia', unit: 'novos no dia' }]} />
          : (
            <Table>
              <TableHeader><TableRow>
                <TableHead className="px-0">Conta</TableHead><TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Variação</TableHead><TableHead className="px-0 text-right">Novos</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {summaries.map(account => (
                  <TableRow key={account.id}>
                    <TableCell className="max-w-28 truncate px-0 sm:max-w-40" title={account.igUsername}>@{account.igUsername}</TableCell>
                    <TableCell className="text-right tabular-nums">{number(account.followers)}</TableCell>
                    <TableCell className="text-right tabular-nums">{account.change === null ? '-' : signed(account.change)}</TableCell>
                    <TableCell className="px-0 text-right tabular-nums">{number(account.newFollowers)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
      </Card>

      <section className="space-y-3">
        <div className="space-y-1">
          <h2 className="font-medium">Publicações dos últimos {range.label.replace('d', ' dias')}</h2>
          <p className="text-sm text-muted-foreground">Os números são o acumulado de cada publicação desde a postagem. A Meta pode levar até 48 horas para atualizar.</p>
        </div>
        <Card className="gap-0 overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="px-4">Publicação</TableHead>
                {showAccount && <TableHead>Conta</TableHead>}
                <TableHead aria-sort={sort ? undefined : 'descending'}>
                  <Link href={href({})} className="inline-flex items-center gap-1">Data{!sort && <ArrowDown className="size-3.5" />}</Link>
                </TableHead>
                {(Object.keys(columns) as Column[]).map(key => (
                  <TableHead key={key} className="text-right last:pr-4" aria-sort={sort === key ? 'descending' : undefined}>
                    <Link href={href({ sort: key })} className="inline-flex items-center gap-1">
                      {sort === key && <ArrowDown className="size-3.5" />}{columns[key].label}
                    </Link>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {posts.map(post => (
                <TableRow key={post.accountId + post.id}>
                  <TableCell className="max-w-36 truncate px-4 sm:max-w-52" title={post.caption ?? undefined}>
                    {process.env.MANOCHAT_MODE === 'demo' ? post.caption ?? post.shortcode
                      : <a href={post.permalink} target="_blank" rel="noreferrer" className="underline">{post.caption ?? post.shortcode}</a>}
                  </TableCell>
                  {showAccount && <TableCell className="max-w-36 truncate" title={post.account}>@{post.account}</TableCell>}
                  <TableCell className="text-muted-foreground tabular-nums">{formatDate(post.postedAt!)}</TableCell>
                  {(Object.keys(columns) as Column[]).map(key => <TableCell key={key} className="text-right tabular-nums last:pr-4">{number(post[key])}</TableCell>)}
                </TableRow>
              ))}
              {!posts.length && (
                <TableRow>
                  <TableCell colSpan={showAccount ? 10 : 9} className="px-4 py-8 text-center text-muted-foreground">Nenhuma publicação no período</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
        {pages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
            <span>Página {page} de {pages}</span>
            <div className="flex gap-2">
              {page > 1 && <Button nativeButton={false} variant="outline" size="sm" render={<Link href={href({ sort: sort ?? undefined, page: page - 1 })} />}>Anterior</Button>}
              {page < pages && <Button nativeButton={false} variant="outline" size="sm" render={<Link href={href({ sort: sort ?? undefined, page: page + 1 })} />}>Próxima</Button>}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
