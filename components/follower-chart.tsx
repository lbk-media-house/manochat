'use client';

import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { axisTicks, shortDay } from '@/lib/metrics-summary';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Day = { day: string; followers: number | null; newFollowers: number | null };

const number = (value: number) => value.toLocaleString('pt-BR');

export function FollowerChart({ days }: { days: Day[] }) {
  const points = days.filter((day): day is Day & { followers: number } => day.followers !== null);
  const [active, setActive] = useState<number | null>(null);
  if (points.length < 2) {
    return <p className="py-8 text-center text-sm text-muted-foreground">O gráfico aparece quando houver pelo menos dois dias registrados.</p>;
  }

  const totals = points.map(point => point.followers);
  const ticks = axisTicks(Math.min(...totals), Math.max(...totals));
  const [low, high] = [ticks[0], ticks.at(-1)!];
  const start = Date.parse(points[0].day);
  const span = Date.parse(points.at(-1)!.day) - start;
  const x = (point: Day) => (Date.parse(point.day) - start) / span * 100;
  const y = (value: number) => (high - value) / (high - low) * 100;
  const last = points.length - 1;
  const current = active === null ? null : points[active];

  function track(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientX - box.left) / box.width * 100;
    setActive(points.reduce((best, point, i) => Math.abs(x(point) - at) < Math.abs(x(points[best]) - at) ? i : best, 0));
  }

  function step(event: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, (active ?? last) + move)));
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2 text-xs text-muted-foreground tabular-nums">
        <div className="relative h-44 shrink-0" aria-hidden="true">
          {/* O maior rótulo define a largura da coluna. */}
          <span className="invisible">{number(high)}</span>
          {ticks.map(tick => <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: y(tick) + '%' }}>{number(tick)}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div role="group" tabIndex={0} className="relative h-44 touch-pan-y rounded-sm outline-offset-4 focus-visible:outline-2"
            aria-label={`Seguidores por dia, de ${number(totals[0])} em ${shortDay(points[0].day)} a ${number(totals[last])} em ${shortDay(points[last].day)}. Use as setas para percorrer.`}
            onPointerMove={track} onPointerDown={track} onPointerLeave={() => setActive(null)}
            onFocus={() => setActive(active ?? last)} onBlur={() => setActive(null)} onKeyDown={step}>
            {ticks.map(tick => <div key={tick} className="absolute inset-x-0 h-px bg-border/50" style={{ top: y(tick) + '%' }} />)}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
              <polyline points={points.map(point => `${x(point)},${y(point.followers)}`).join(' ')} fill="none" stroke="var(--chart-2)"
                strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>
            {current && <div className="absolute inset-y-0 w-px bg-muted-foreground" style={{ left: x(current) + '%' }} />}
            <div className="absolute size-2.5 -translate-1/2 rounded-full bg-chart-2 ring-2 ring-card"
              style={{ left: x(current ?? points[last]) + '%', top: y((current ?? points[last]).followers) + '%' }} />
            {current && (
              <div role="status" className="pointer-events-none absolute top-0 z-10 rounded-md border bg-popover px-2.5 py-1.5 whitespace-nowrap text-popover-foreground shadow-md"
                style={x(current) > 50 ? { right: `calc(${100 - x(current)}% + 10px)` } : { left: `calc(${x(current)}% + 10px)` }}>
                <p className="text-muted-foreground">{shortDay(current.day)}</p>
                <p className="font-medium">{number(current.followers)} seguidores</p>
                {current.newFollowers !== null && <p>{number(current.newFollowers)} novos no dia</p>}
              </div>
            )}
          </div>
          <div className="mt-2 flex justify-between" aria-hidden="true">
            <span>{shortDay(points[0].day)}</span><span>{shortDay(points[last].day)}</span>
          </div>
        </div>
      </div>
      <details className="text-sm">
        <summary className="w-fit cursor-pointer text-muted-foreground">Ver em tabela</summary>
        <div className="mt-2 max-h-72 overflow-y-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead className="px-0">Dia</TableHead><TableHead className="text-right">Seguidores</TableHead><TableHead className="px-0 text-right">Novos no dia</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {days.toReversed().map(day => (
                <TableRow key={day.day}>
                  <TableCell className="px-0 tabular-nums">{shortDay(day.day)}</TableCell>
                  <TableCell className="text-right tabular-nums">{day.followers === null ? '-' : number(day.followers)}</TableCell>
                  <TableCell className="px-0 text-right tabular-nums">{day.newFollowers === null ? '-' : number(day.newFollowers)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </details>
    </div>
  );
}
