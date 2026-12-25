import { DayChart } from '@/components/day-chart';
import { answered, Steps } from '@/components/steps';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { Results } from '@/lib/results';

const TOP = 10;
const TYPES: Record<string, string> = { comment: 'Comentário', dm: 'Mensagem direta', story_reply: 'Resposta a story', mention: 'Menção' };

const number = (value: number) => value.toLocaleString('pt-BR');
const share = (part: number, whole: number) => whole ? ` (${Math.round(part / whole * 100)}%)` : '';

/** Resultados de uma regra. Serve ao painel e ao relatório público, por isso não recebe dados de pessoas. */
export function RuleResults({ results: { total, days, origins, buttons } }: { results: Results }) {
  if (!total.matched) return <Card className="p-5"><p className="py-6 text-center text-muted-foreground">Nenhum pedido no período</p></Card>;
  const measures = [{ label: 'Respostas enviadas', unit: 'enviadas', color: total.linked ? 'var(--muted-foreground)' : 'var(--chart-2)' }];
  if (total.linked) measures.push({ label: 'Com clique', unit: 'com clique', color: 'var(--chart-2)' });
  return (
    <>
      <Card className="p-5"><Steps steps={[{ label: 'Pedidos', value: total.matched, note: 'mensagens com a palavra' }, ...answered(total)]} /></Card>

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
