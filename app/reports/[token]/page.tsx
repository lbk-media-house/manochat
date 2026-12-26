import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RangeSelector } from '@/components/range-selector';
import { RuleResults } from '@/components/rule-results';
import { findReport, reportResults, RESULT_RANGES, resultRange } from '@/lib/results';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Resultados', description: null, robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** Página pública. Mostra somente contagens, publicações e o texto dos botões. */
export default async function ReportPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ range?: string }> }) {
  const { token } = await params;
  const rule = await findReport(token);
  if (!rule) notFound();
  const range = resultRange((await searchParams).range);

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold break-words">Resultados: {rule.primaryTerm}</h1>
          <p className="text-sm text-muted-foreground">Respostas automáticas de @{rule.account}</p>
        </div>
        <RangeSelector active={range.key} basePath={'/reports/' + token} keys={RESULT_RANGES} initial="30d" />
      </div>
      <RuleResults results={await reportResults(rule.id, range.hours / 24)} />
      <p className="text-sm text-muted-foreground">Relatório gerado pelo ManoChat</p>
    </main>
  );
}
