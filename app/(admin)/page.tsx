import Link from 'next/link';
import { Demo } from '@/components/demo';
import { NoAccount } from '@/components/no-account';
import { accounts, db, events, keywords } from '@/lib/db';
import { selectedAccount } from '@/lib/accounts';
import { sql, gte, eq, and, desc, type SQL } from 'drizzle-orm';
import { AlertTriangle, BarChart3, CircleAlert, CircleCheck, Hash, ShieldCheck, TrendingUp } from 'lucide-react';
import { StatCard } from '@/components/stat-card';
import { RangeSelector } from '@/components/range-selector';
import { Sparkline } from '@/components/sparkline';
import { answered, percent, Steps } from '@/components/steps';
import { readHealth } from '@/lib/health';
import { funnel } from '@/lib/results';
import { Badge } from '@/components/ui/badge';
import { parseRange } from '@/lib/range';
import { Card } from '@/components/ui/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';

export const dynamic = 'force-dynamic';

const linkedTo = (condition: SQL) => sql`exists (select 1 from link_sends s where s.event_id = ${events.id} and s.delivered and ${condition})`;

export default async function DashboardPage({ searchParams: searchParamsPromise }: { searchParams: Promise<{ range?: string }> }) {
  const searchParams = await searchParamsPromise;
  const range = parseRange(searchParams.range);

  const { list, selected, showAccount } = await selectedAccount();
  if (!list.length) return <div className="space-y-6"><h1 className="text-xl font-semibold">Visão geral</h1><NoAccount /></div>;
  const ofAccount = selected ? eq(keywords.accountId, selected.id) : undefined;

  const [total, health] = await Promise.all([funnel(range.since, selected?.id), readHealth()]);
  const [activeKw] = await db.select({ c: sql<number>`count(*)::int` }).from(keywords).where(and(ofAccount, eq(keywords.isActive, true)));

  const topKw = await db
    .select({ id: keywords.id, term: keywords.primaryTerm, account: accounts.igUsername, count: sql<number>`count(${events.id})::int`,
      linked: sql<number>`(count(${events.id}) filter (where ${linkedTo(sql`true`)}))::int`, clicked: sql<number>`(count(${events.id}) filter (where ${linkedTo(sql`s.clicks > 0`)}))::int` })
    .from(keywords)
    .innerJoin(accounts, eq(accounts.id, keywords.accountId))
    .leftJoin(events, and(eq(events.matchedKeywordId, keywords.id), eq(events.status, 'matched_sent'), gte(events.receivedAt, range.since)))
    .where(ofAccount)
    .groupBy(keywords.id, keywords.primaryTerm, accounts.igUsername)
    .orderBy(desc(sql`count(${events.id})`))
    .limit(5);

  const bucketMs = range.bucketHours * 3600 * 1000;
  const bucketCount = Math.ceil(range.hours / range.bucketHours);
  const seriesRows = await db.execute(sql`
    SELECT
      floor(extract(epoch from (now() - received_at)) / ${range.bucketHours * 3600})::int AS bucket,
      count(*)::int AS c
    FROM events
    WHERE received_at >= ${range.since.toISOString()}::timestamptz AND status <> 'self_ignored'
      ${selected ? sql`AND account_id = ${selected.id}` : sql``}
    GROUP BY 1
  `);
  const counts = new Array(bucketCount).fill(0);
  for (const row of seriesRows as unknown as { bucket: number; c: number }[]) {
    const idx = bucketCount - 1 - row.bucket;
    if (idx >= 0 && idx < bucketCount) counts[idx] = row.c;
  }
  const labels = counts.map((_, i) => {
    const d = new Date(range.since.getTime() + range.hours * 3600000 - (bucketCount - 1 - i) * bucketMs);
    return range.bucketLabel(d);
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold">Visão geral</h1>
          <Badge variant={health.ok ? 'outline' : 'destructive'} render={<Link href="/status" />}>{health.ok ? <CircleCheck /> : <CircleAlert />}{health.ok ? 'Tudo funcionando' : 'Precisa de atenção'}</Badge>
        </div>
        <RangeSelector active={range.key} basePath="/" />
      </div>

      {process.env.MANOCHAT_MODE === 'demo' && <Demo />}
      <Card className="p-5">
        <Steps steps={[
          { label: 'Mensagens recebidas', value: total.received, note: 'comentários, DMs e stories' },
          { label: 'Pedidos', value: total.matched, note: total.received ? percent(total.matched, total.received) + ' com uma palavra sua' : null },
          ...answered(total)
        ]} />
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label={`Falhas ${range.label}`} value={total.failed} hint={total.matched ? percent(total.failed, total.matched) + ' dos pedidos' : undefined} Icon={AlertTriangle} accent={total.failed > 0 ? 'danger' : 'default'} />
        <StatCard label={`Retidos ${range.label}`} value={total.held} hint={total.released ? `${total.released.toLocaleString('pt-BR')} enviados por você` : undefined} Icon={ShieldCheck} />
        <StatCard label="Palavras ativas" value={activeKw.c} Icon={Hash} />
      </div>

      <Card className="gap-3 p-5">
        <h2 className="font-medium flex items-center gap-2"><BarChart3 className="w-4 h-4 text-muted-foreground" /> Mensagens recebidas</h2>
        {total.received > 0
          ? <Sparkline buckets={counts} labels={labels} />
          : <div className="text-sm text-muted-foreground py-8 text-center">Nenhuma mensagem no período</div>}
      </Card>

      <Card className="gap-3 p-5">
        <h2 className="font-medium flex items-center gap-2"><TrendingUp className="w-4 h-4 text-muted-foreground" /> Palavras mais usadas ({range.label})</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="px-0">Palavra</TableHead>
              {showAccount && <TableHead className="hidden sm:table-cell">Conta</TableHead>}
              <TableHead className="text-right">Enviadas</TableHead>
              <TableHead className="px-0 text-right">Com clique</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {topKw.filter(k => k.count > 0).map(k => (
              <TableRow key={k.id}>
                <TableCell className="px-0"><Link href={`/keywords/${k.id}/results`} className="underline decoration-border underline-offset-2 hover:decoration-foreground">{k.term}</Link>
                  {showAccount && <span className="block max-w-20 truncate text-muted-foreground sm:hidden">@{k.account}</span>}</TableCell>
                {showAccount && <TableCell className="hidden text-muted-foreground sm:table-cell">@{k.account}</TableCell>}
                <TableCell className="text-right tabular-nums">{k.count}</TableCell>
                <TableCell className="px-0 text-right tabular-nums">{k.linked ? <>{k.clicked} <span className="text-muted-foreground">({percent(k.clicked, k.linked)})</span></> : '-'}</TableCell>
              </TableRow>
            ))}
            {!topKw.some(k => k.count > 0) && (
              <TableRow>
                <TableCell colSpan={showAccount ? 4 : 3} className="py-4 text-center text-muted-foreground">Nenhuma DM enviada no período</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
