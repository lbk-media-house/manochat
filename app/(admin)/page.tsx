import Link from 'next/link';
import { Demo } from '@/components/demo';
import { accounts, db, events, keywords } from '@/lib/db';
import { selectedAccount } from '@/lib/accounts';
import { sql, gte, eq, and, desc } from 'drizzle-orm';
import { Activity, Send, AlertTriangle, Hash, BarChart3, TrendingUp, ShieldCheck } from 'lucide-react';
import { StatCard } from '@/components/stat-card';
import { RangeSelector } from '@/components/range-selector';
import { Sparkline } from '@/components/sparkline';
import { parseRange } from '@/lib/range';
import { Card } from '@/components/ui/card';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';

export const dynamic = 'force-dynamic';

export default async function DashboardPage({ searchParams: searchParamsPromise }: { searchParams: Promise<{ range?: string }> }) {
  const searchParams = await searchParamsPromise;
  const range = parseRange(searchParams.range);

  const { selected, showAccount } = await selectedAccount();
  const inRange = and(gte(events.receivedAt, range.since), selected ? eq(events.accountId, selected.id) : undefined);
  const ofAccount = selected ? eq(keywords.accountId, selected.id) : undefined;

  const [total] = await db.select({ c: sql<number>`count(*)::int` }).from(events).where(inRange);
  const [sent] = await db.select({ c: sql<number>`count(*)::int` }).from(events).where(and(inRange, eq(events.status, 'matched_sent')));
  const [failed] = await db.select({ c: sql<number>`count(*)::int` }).from(events).where(and(inRange, eq(events.status, 'matched_failed')));
  const [held] = await db.select({ c: sql<number>`count(*)::int` }).from(events).where(and(inRange, eq(events.status, 'held')));
  const [activeKw] = await db.select({ c: sql<number>`count(*)::int` }).from(keywords).where(and(ofAccount, eq(keywords.isActive, true)));

  const topKw = await db
    .select({ id: keywords.id, term: keywords.primaryTerm, account: accounts.igUsername, count: sql<number>`count(${events.id})::int` })
    .from(keywords)
    .innerJoin(accounts, eq(accounts.id, keywords.accountId))
    .leftJoin(events, and(eq(events.matchedKeywordId, keywords.id), eq(events.status, 'matched_sent'), gte(events.dmSentAt, range.since)))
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
    WHERE received_at >= ${range.since.toISOString()}::timestamptz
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

  const errorRate = total.c > 0 ? Math.round((failed.c / total.c) * 100) : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-y-3">
        <h1 className="text-xl font-semibold">Visão geral</h1>
        <RangeSelector active={range.key} basePath="/" />
      </div>

      {process.env.MANOCHAT_MODE === 'demo' && <Demo />}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatCard label={`Eventos ${range.label}`} value={total.c} Icon={Activity} />
        <StatCard label={`Mensagens ${range.label}`} value={sent.c} Icon={Send} accent="success" />
        <StatCard label={`Falhas ${range.label}`} value={failed.c} hint={`${errorRate}% de erro`} Icon={AlertTriangle} accent={failed.c > 0 ? 'danger' : 'default'} />
        <StatCard label={`Retidos ${range.label}`} value={held.c} Icon={ShieldCheck} />
        <StatCard label="Palavras ativas" value={activeKw.c} Icon={Hash} />
      </div>

      <Card className="gap-3 p-5">
        <h2 className="font-medium flex items-center gap-2"><BarChart3 className="w-4 h-4 text-muted-foreground" /> Volume de eventos</h2>
        {total.c > 0
          ? <Sparkline buckets={counts} labels={labels} />
          : <div className="text-sm text-muted-foreground py-8 text-center">Sem eventos no período</div>}
      </Card>

      <Card className="gap-3 p-5">
        <h2 className="font-medium flex items-center gap-2"><TrendingUp className="w-4 h-4 text-muted-foreground" /> Palavras mais usadas ({range.label})</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="px-0">Palavra</TableHead>
              {showAccount && <TableHead>Conta</TableHead>}
              <TableHead className="px-0 text-right">Mensagens</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {topKw.filter(k => k.count > 0).map(k => (
              <TableRow key={k.id}>
                <TableCell className="px-0"><Link href={`/keywords/${k.id}/results`} className="underline decoration-border underline-offset-2 hover:decoration-foreground">{k.term}</Link></TableCell>
                {showAccount && <TableCell className="text-muted-foreground">@{k.account}</TableCell>}
                <TableCell className="px-0 text-right tabular-nums">{k.count}</TableCell>
              </TableRow>
            ))}
            {!topKw.some(k => k.count > 0) && (
              <TableRow>
                <TableCell colSpan={showAccount ? 3 : 2} className="py-4 text-center text-muted-foreground">Nenhuma DM enviada no período</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
