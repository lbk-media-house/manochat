'use client';

import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { axisTicks, shortDay } from '@/lib/metrics-summary';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export interface Day { day: string; values: (number | null)[] }
/** Sem cor, a medida aparece na leitura do dia e na tabela, mas não no gráfico. */
export interface Measure { label: string; unit: string; color?: string }

const number = (value: number) => value.toLocaleString('pt-BR');

/** Linhas por dia. A primeira medida define os dias desenhados. */
export function DayChart({ name, days, measures, fromZero = false }: { name: string; days: Day[]; measures: Measure[]; fromZero?: boolean }) {
  const points = days.filter(day => day.values[0] !== null);
  const lines = measures.flatMap((measure, i) => measure.color ? [{ ...measure, color: measure.color, of: (point: Day) => point.values[i] ?? 0 }] : []);
  const [active, setActive] = useState<number | null>(null);
  if (points.length < 2) {
    return <p className="py-8 text-center text-sm text-muted-foreground">O gráfico aparece quando houver pelo menos dois dias registrados.</p>;
  }

  const totals = points.flatMap(point => lines.map(line => line.of(point)));
  const ticks = axisTicks(fromZero ? 0 : Math.min(...totals), Math.max(...totals));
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
      {lines.length > 1 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {lines.map(line => <li key={line.label} className="flex items-center gap-2"><span className="h-0.5 w-4 rounded-full" style={{ background: line.color }} />{line.label}</li>)}
        </ul>
      )}
      <div className="flex gap-2 text-xs text-muted-foreground tabular-nums">
        <div className="relative h-44 shrink-0" aria-hidden="true">
          {/* O maior rótulo define a largura da coluna. */}
          <span className="invisible">{number(high)}</span>
          {ticks.map(tick => <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: y(tick) + '%' }}>{number(tick)}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div role="group" tabIndex={0} className="relative h-44 touch-pan-y rounded-sm outline-offset-4 focus-visible:outline-2"
            aria-label={`${name}, de ${number(lines[0].of(points[0]))} em ${shortDay(points[0].day)} a ${number(lines[0].of(points[last]))} em ${shortDay(points[last].day)}. Use as setas para percorrer.`}
            onPointerMove={track} onPointerDown={track} onPointerLeave={() => setActive(null)}
            onFocus={() => setActive(active ?? last)} onBlur={() => setActive(null)} onKeyDown={step}>
            {ticks.map(tick => <div key={tick} className="absolute inset-x-0 h-px bg-border/50" style={{ top: y(tick) + '%' }} />)}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
              {lines.map(line => (
                <polyline key={line.label} points={points.map(point => `${x(point)},${y(line.of(point))}`).join(' ')} fill="none" stroke={line.color}
                  strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              ))}
            </svg>
            {current && <div className="absolute inset-y-0 w-px bg-muted-foreground" style={{ left: x(current) + '%' }} />}
            {lines.map(line => (
              <div key={line.label} className="absolute size-2.5 -translate-1/2 rounded-full ring-2 ring-card"
                style={{ background: line.color, left: x(current ?? points[last]) + '%', top: y(line.of(current ?? points[last])) + '%' }} />
            ))}
            {current && (
              <div role="status" className="pointer-events-none absolute top-0 z-10 rounded-md border bg-popover px-2.5 py-1.5 whitespace-nowrap text-popover-foreground shadow-md"
                style={x(current) > 50 ? { right: `calc(${100 - x(current)}% + 10px)` } : { left: `calc(${x(current)}% + 10px)` }}>
                <p className="text-muted-foreground">{shortDay(current.day)}</p>
                {measures.map((measure, i) => current.values[i] !== null && (
                  <p key={measure.label} className="flex items-center gap-2">
                    {lines.length > 1 && <span className="h-0.5 w-3 rounded-full" style={{ background: measure.color }} />}
                    <span><span className="font-medium">{number(current.values[i])}</span> {measure.unit}</span>
                  </p>
                ))}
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
              <TableHead className="px-0">Dia</TableHead>
              {measures.map(measure => <TableHead key={measure.label} className="text-right last:pr-0">{measure.label}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody>
              {days.toReversed().map(day => (
                <TableRow key={day.day}>
                  <TableCell className="px-0 tabular-nums">{shortDay(day.day)}</TableCell>
                  {measures.map((measure, i) => {
                    const value = day.values[i];
                    return <TableCell key={measure.label} className="text-right tabular-nums last:pr-0">{value === null ? '-' : number(value)}</TableCell>;
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </details>
    </div>
  );
}
