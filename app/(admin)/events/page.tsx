import { KeywordFilter } from '@/components/keyword-filter';
import { z } from 'zod';
import { accounts, db, events, keywords } from '@/lib/db';
import { selectedAccount } from '@/lib/accounts';
import { sql, desc, eq, and, ilike, or, gte } from 'drizzle-orm';
import { Activity, Search, Filter, ChevronLeft, ChevronRight } from 'lucide-react';
import { RangeSelector } from '@/components/range-selector';
import { parseRange } from '@/lib/range';
import { pageNumbers } from '@/lib/pagination';
import { formatDateTimeFull } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { decisionReasonLabel } from '@/lib/intent/types';
import { releaseEvent, simulateTap } from './actions';

export const dynamic = 'force-dynamic';

const STATUS_BADGES: Record<string, { variant: 'secondary' | 'outline' | 'destructive'; className?: string }> = {
  matched_sent: { variant: 'secondary' },
  matched_failed: { variant: 'destructive' },
  no_match: { variant: 'outline', className: 'text-muted-foreground' },
  deduped: { variant: 'outline', className: 'text-primary border-primary/40' },
  rate_limited: { variant: 'outline', className: 'text-primary border-primary/40' },
  self_ignored: { variant: 'outline', className: 'text-muted-foreground' },
  pending: { variant: 'outline', className: 'text-accent-foreground border-accent-foreground/40' },
  held: { variant: 'outline', className: 'text-primary border-primary/40' },
  awaiting_tap: { variant: 'outline', className: 'text-accent-foreground border-accent-foreground/40' },
  step_answered: { variant: 'outline', className: 'text-muted-foreground' },
  moderated: { variant: 'outline', className: 'text-primary border-primary/40' }
};

const STATUS_TABS = ['all', 'matched_sent', 'awaiting_tap', 'held', 'moderated', 'no_match', 'deduped', 'matched_failed', 'rate_limited', 'pending'];

const TEST_LABELS: Record<string, string> = {
  test_identified: 'Visitante identificado', test_received: 'Recebido sem envio', test_blocked: 'Envio bloqueado'
};

const LABELS: Record<string, string> = { ...TEST_LABELS, awaiting_tap: 'Aguardando toque', step_answered: 'Respondeu ao botão' };

function buildHref(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '' && v !== 'all') sp.set(k, String(v));
  });
  const q = sp.toString();
  return q ? `/events?${q}` : '/events';
}

export default async function EventsPage({ searchParams: searchParamsPromise }: { searchParams: Promise<{ status?: string; page?: string; range?: string; q?: string; keyword?: string }> }) {
  const searchParams = await searchParamsPromise;
  const testing = process.env.MANOCHAT_MODE === 'test';
  const tabs = testing ? [...STATUS_TABS, ...Object.keys(TEST_LABELS)] : STATUS_TABS;
  const page = Math.max(1, parseInt(searchParams.page ?? '1') || 1);
  const pageSize = 50;
  const range = parseRange(searchParams.range);
  const q = searchParams.q?.trim() ?? '';
  const keywordFilter = z.string().uuid().safeParse(searchParams.keyword).data;

  const { selected, showAccount } = await selectedAccount();
  const filters = [gte(events.receivedAt, range.since)];
  if (selected) filters.push(eq(events.accountId, selected.id));
  if (searchParams.status && searchParams.status !== 'all') filters.push(eq(events.status, searchParams.status));
  if (q) filters.push(or(ilike(events.rawText, `%${q}%`), ilike(events.fromUsername, `%${q}%`))!);
  if (keywordFilter) filters.push(eq(events.matchedKeywordId, keywordFilter));
  const where = and(...filters);

  const [{ c: total }] = await db.select({ c: sql<number>`count(*)::int` }).from(events).where(where);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);

  const rows = await db.select({
    id: events.id, eventType: events.eventType, fromUsername: events.fromUsername, fromIgUserId: events.fromIgUserId,
    rawText: events.rawText, status: events.status, statusDetail: events.statusDetail, receivedAt: events.receivedAt,
    decisionReason: events.decisionReason, secondSentAt: events.secondSentAt,
    keywordTerm: keywords.primaryTerm, account: accounts.igUsername
  }).from(events).innerJoin(accounts, eq(accounts.id, events.accountId))
    .leftJoin(keywords, eq(events.matchedKeywordId, keywords.id))
    .where(where).orderBy(desc(events.receivedAt)).limit(pageSize).offset((safePage - 1) * pageSize);

  const allKeywords = await db.select({ id: keywords.id, term: keywords.primaryTerm, account: accounts.igUsername })
    .from(keywords).innerJoin(accounts, eq(accounts.id, keywords.accountId))
    .where(selected ? eq(keywords.accountId, selected.id) : undefined).orderBy(keywords.primaryTerm);
  const keywordOptions = allKeywords.map(k => ({ id: k.id, term: showAccount ? `${k.term} (@${k.account})` : k.term }));

  const fromIdx = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const toIdx = Math.min(safePage * pageSize, total);

  const baseParams = { status: searchParams.status, range: searchParams.range, q: q || undefined, keyword: keywordFilter };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-y-3 flex-wrap gap-3">
        <h1 className="text-xl font-semibold flex items-center gap-2"><Activity className="w-5 h-5 text-muted-foreground" /> Eventos</h1>
        <RangeSelector active={range.key} basePath="/events" extraParams={{ status: searchParams.status, q: q || undefined, keyword: keywordFilter }} />
      </div>

      <Card className="p-3">
        <form className="flex flex-wrap gap-2 items-center" action="/events" method="get">
          {searchParams.range && <input type="hidden" name="range" value={searchParams.range} />}
          {searchParams.status && <input type="hidden" name="status" value={searchParams.status} />}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <Input type="text" name="q" defaultValue={q} placeholder="Buscar em texto ou @usuário…" className="pl-9" />
          </div>
          <KeywordFilter selected={keywordFilter} options={keywordOptions} />
          <Button type="submit"><Filter className="w-4 h-4" /> Filtrar</Button>
          {(q || keywordFilter) && (
            <Button nativeButton={false} variant="outline" render={<a href={buildHref({ status: searchParams.status, range: searchParams.range })} />}>Limpar</Button>
          )}
        </form>
      </Card>

      <div className="flex flex-wrap gap-1 text-sm">
        {tabs.map(s => {
          const href = buildHref({ ...baseParams, status: s });
          const active = (searchParams.status ?? 'all') === s;
          return (
            <a
              key={s}
              href={href}
              className={cn(
                'rounded-lg px-3 py-1 no-underline transition-colors',
                active
                  ? 'bg-secondary text-secondary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              )}
            >{LABELS[s] ?? s}</a>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-y-3 text-sm text-muted-foreground">
        <span>{total === 0 ? 'Nenhum evento' : `Mostrando ${fromIdx}-${toIdx} de ${total.toLocaleString('pt-BR')} (página ${safePage} de ${totalPages})`}</span>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="px-4">Quando</TableHead>
              {showAccount && <TableHead>Conta</TableHead>}
              <TableHead>Tipo</TableHead>
              <TableHead>De</TableHead>
              <TableHead>Texto</TableHead>
              <TableHead>Keyword</TableHead>
              <TableHead>Motivo</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Ação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(r => {
              const badge = STATUS_BADGES[r.status] ?? { variant: 'outline' as const };
              return (
                <TableRow key={r.id}>
                  <TableCell className="px-4 text-muted-foreground tabular-nums">{formatDateTimeFull(r.receivedAt)}</TableCell>
                  {showAccount && <TableCell>@{r.account}</TableCell>}
                  <TableCell>{r.eventType}</TableCell>
                  <TableCell>{r.fromUsername ?? r.fromIgUserId}</TableCell>
                  <TableCell className="max-w-xs truncate" title={r.rawText ?? ''}>{r.rawText ?? '-'}</TableCell>
                  <TableCell>{r.keywordTerm ?? '-'}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {r.decisionReason || !r.secondSentAt ? decisionReasonLabel(r.decisionReason) : ''}
                    {r.secondSentAt && <span className="block">2ª mensagem enviada</span>}
                  </TableCell>
                  <TableCell><Badge variant={badge.variant} className={badge.className}>{LABELS[r.status] ?? r.status}</Badge></TableCell>
                  <TableCell className="text-right">
                    {r.status === 'held' && (
                      <form action={releaseEvent.bind(null, r.id)}>
                        <Button type="submit" variant="outline" size="sm">Enviar mesmo assim</Button>
                      </form>
                    )}
                    {r.status === 'awaiting_tap' && process.env.MANOCHAT_MODE === 'demo' && (
                      <form action={simulateTap.bind(null, r.id)}>
                        <Button type="submit" variant="outline" size="sm">Simular toque</Button>
                      </form>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {!rows.length && (
              <TableRow>
                <TableCell colSpan={showAccount ? 9 : 8} className="px-4 py-8 text-center text-muted-foreground">Nenhum evento</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {totalPages > 1 && (
        <div className="flex justify-center gap-1 text-sm">
          {safePage > 1 && (
            <a href={buildHref({ ...baseParams, page: safePage - 1 })} className="flex items-center rounded-lg border border-border bg-card px-3 py-1 transition-colors hover:bg-accent hover:text-accent-foreground"><ChevronLeft className="w-4 h-4" /></a>
          )}
          {pageNumbers(safePage, totalPages).map((n, i) =>
            n === '…'
              ? <span key={`gap-${i}`} className="px-3 py-1 text-muted-foreground">…</span>
              : <a
                  key={n}
                  href={buildHref({ ...baseParams, page: n })}
                  className={cn(
                    'rounded-lg border px-3 py-1 transition-colors',
                    n === safePage
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border bg-card hover:bg-accent hover:text-accent-foreground'
                  )}
                >{n}</a>
          )}
          {safePage < totalPages && (
            <a href={buildHref({ ...baseParams, page: safePage + 1 })} className="flex items-center rounded-lg border border-border bg-card px-3 py-1 transition-colors hover:bg-accent hover:text-accent-foreground"><ChevronRight className="w-4 h-4" /></a>
          )}
        </div>
      )}
    </div>
  );
}
