import { DayChart } from '@/components/day-chart';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { Counts, Results } from '@/lib/results';

const TOP = 10;
const TYPES: Record<string, string> = { comment: 'Comentário', dm: 'Mensagem direta', story_reply: 'Resposta a story', mention: 'Menção' };

const number = (value: number) => value.toLocaleString('pt-BR');
const percent = (part: number, whole: number) => Math.round(part / whole * 100) + '%';
const share = (part: number, whole: number) => whole ? ` (${percent(part, whole)})` : '';

function Steps({ matched, sent, linked, clicked }: Counts) {
  const steps = [
    { label: 'Pedidos', value: matched, note: 'mensagens com a palavra' },
    { label: 'Respostas enviadas', value: sent, note: matched ? percent(sent, matched) + ' dos pedidos' : null },
    ...(linked ? [{ label: 'Com clique', value: clicked, note: percent(clicked, linked) + (linked === sent ? ' das respostas' : ` das ${number(linked)} com botões`) }] : [])
  ];
  return (
    <dl className="space-y-4">
      {steps.map(({ label, value, note }) => (
        <div key={label} className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[13rem_1fr] sm:items-center">
          <dt><span className="font-medium">{label}</span>{note && <span className="block text-sm text-muted-foreground">{note}</span>}</dt>
          <dd className="flex items-center gap-3">
            {/* A escala desconta o espaço do número, para as barras manterem a proporção. */}
            <span className="h-5 shrink-0 rounded-r-sm bg-chart-2" style={{ width: `calc((100% - 6rem) * ${value / matched})`, minWidth: value ? 2 : 0 }} />
            <span className="shrink-0 text-2xl font-semibold tabular-nums">{number(value)}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Resultados de uma regra. Serve ao painel e ao relatório público, por isso não recebe dados de pessoas. */
export function RuleResults({ results: { total, days, origins, buttons } }: { results: Results }) {
  if (!total.matched) return <Card className="p-5"><p className="py-6 text-center text-muted-foreground">Nenhum pedido no período</p></Card>;
  const measures = [{ label: 'Respostas enviadas', unit: 'enviadas', color: total.linked ? 'var(--muted-foreground)' : 'var(--chart-2)' }];
  if (total.linked) measures.push({ label: 'Com clique', unit: 'com clique', color: 'var(--chart-2)' });
  return (
    <>
      <Card className="p-5"><Steps {...total} /></Card>

      <Card className="gap-4 p-5">
        <h2 className="font-medium">Respostas por dia</h2>
        <DayChart name="Respostas enviadas por dia" fromZero measures={measures} days={days.map(({ day, sent, clicked }) => ({ day, values: total.linked ? [sent, clicked] : [sent] }))} />
      </Card>

      {buttons.length > 0 && (
        <Card className="gap-3 p-5">
          <h2 className="font-medium">Botões</h2>
          <Table>
            <TableHeader><TableRow>
              <TableHead className="px-0">Botão</TableHead><TableHead className="hidden sm:table-cell">Destino</TableHead><TableHead className="text-right">Enviado</TableHead><TableHead className="px-0 text-right">Com clique</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {buttons.map((button, i) => (
                <TableRow key={i}>
                  <TableCell className="px-0 whitespace-normal">{button.title}{button.position === null && <span className="text-muted-foreground"> (retirado)</span>}</TableCell>
                  <TableCell className="hidden max-w-64 truncate text-muted-foreground sm:table-cell">{new URL(button.url).hostname}</TableCell>
                  <TableCell className="text-right tabular-nums">{number(button.sent)}</TableCell>
                  <TableCell className="px-0 text-right tabular-nums">{number(button.clicked)}<span className="text-muted-foreground">{share(button.clicked, button.sent)}</span></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Card className="gap-3 p-5">
        <h2 className="font-medium">{origins.length > TOP ? `Origens com mais respostas (${TOP} de ${number(origins.length)})` : 'Origem dos pedidos'}</h2>
        <Table>
          <TableHeader><TableRow>
            <TableHead className="px-0">Origem</TableHead><TableHead className="hidden text-right sm:table-cell">Pedidos</TableHead><TableHead className="text-right">Enviadas</TableHead><TableHead className="px-0 text-right">Com clique</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {origins.slice(0, TOP).map((origin, i) => (
              <TableRow key={i}>
                <TableCell className="max-w-md px-0 whitespace-normal" title={origin.caption ?? undefined}>
                  <span className="line-clamp-2 break-words">
                    {origin.permalink && process.env.MANOCHAT_MODE !== 'demo'
                      ? <a href={origin.permalink} target="_blank" rel="noreferrer" className="underline">{origin.caption ?? origin.shortcode}</a>
                      : origin.caption ?? origin.shortcode ?? TYPES[origin.type] ?? origin.type}
                  </span>
                </TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">{number(origin.matched)}</TableCell>
                <TableCell className="text-right tabular-nums">{number(origin.sent)}</TableCell>
                <TableCell className="px-0 text-right tabular-nums">{origin.linked ? number(origin.clicked) : '-'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
