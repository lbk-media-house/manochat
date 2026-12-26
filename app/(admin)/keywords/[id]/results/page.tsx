import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Download, Pencil } from 'lucide-react';
import { RangeSelector } from '@/components/range-selector';
import { ReportLink } from '@/components/report-link';
import { RuleResults } from '@/components/rule-results';
import { Button } from '@/components/ui/button';
import { findRule, RESULT_RANGES, resultRange, ruleResults } from '@/lib/results';
import { toToken } from '@/lib/token';

export const dynamic = 'force-dynamic';

export default async function ResultsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ range?: string }> }) {
  const rule = await findRule((await params).id);
  if (!rule) notFound();
  const range = resultRange((await searchParams).range);
  const results = await ruleResults(rule.id, range.hours / 24);
  const { waiting, held, repeated, failed, matched, sent } = results.total;
  const rest = matched - sent - waiting - held - repeated - failed;
  const pending = [[waiting, 'sem toque no botão'], [held, 'aguardando revisão'], [repeated, 'de quem já tinha recebido'], [failed, 'com falha no envio'], [rest, 'na fila ou descartados']].filter(([count]) => count);
  const base = `/keywords/${rule.id}/results`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-xl font-semibold break-words">Resultados: {rule.primaryTerm}</h1>
          <p className="text-sm text-muted-foreground">Regra de @{rule.account}</p>
        </div>
        <RangeSelector active={range.key} basePath={base} keys={RESULT_RANGES} initial="30d" />
      </div>

      <RuleResults results={results} />

      {pending.length > 0 && (
        <p className="text-sm text-pretty text-muted-foreground">
          Pedidos sem resposta: {pending.map(([count, reason]) => `${count.toLocaleString('pt-BR')} ${reason}`).join(', ')}.{' '}
          <Link href={`/events?keyword=${rule.id}&range=${range.key}`} className="underline">Ver eventos</Link>
        </p>
      )}

      <ReportLink id={rule.id} url={rule.reportToken && new URL('/reports/' + toToken(rule.reportToken), process.env.NEXTAUTH_URL).href} />

      <div className="flex flex-wrap gap-2">
        <Button nativeButton={false} variant="outline" render={<a href={`${base}/csv?range=${range.key}`} download />}><Download /> Baixar CSV</Button>
        <Button nativeButton={false} variant="outline" render={<Link href={`/keywords/${rule.id}`} />}><Pencil /> Editar regra</Button>
      </div>
    </div>
  );
}
