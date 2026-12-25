export interface Step { label: string; value: number; note?: string | null }

const number = (value: number) => value.toLocaleString('pt-BR');
export const percent = (part: number, whole: number) => Math.round(part / whole * 100) + '%';

/** Etapas comuns ao painel e aos resultados de uma regra. O clique só aparece quando houve envio com botões. */
export function answered({ matched, sent, linked, clicked }: Record<'matched' | 'sent' | 'linked' | 'clicked', number>): Step[] {
  return [
    { label: 'Respostas enviadas', value: sent, note: matched ? percent(sent, matched) + ' dos pedidos' : null },
    ...(linked ? [{ label: 'Com clique', value: clicked, note: percent(clicked, linked) + (linked === sent ? ' das respostas' : ` das ${number(linked)} com botões`) }] : [])
  ];
}

/** Etapas em que cada valor é parte do primeiro. */
export function Steps({ steps }: { steps: Step[] }) {
  const whole = steps[0].value;
  return (
    <dl className="space-y-4">
      {steps.map(({ label, value, note }) => (
        <div key={label} className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[13rem_1fr] sm:items-center">
          <dt><span className="font-medium">{label}</span>{note && <span className="block text-sm text-muted-foreground">{note}</span>}</dt>
          <dd className="flex items-center gap-3">
            {/* A escala desconta o espaço do número, para as barras manterem a proporção. */}
            <span className="h-5 shrink-0 rounded-r-sm bg-chart-2" style={{ width: `calc((100% - 6rem) * ${whole ? value / whole : 0})`, minWidth: value ? 2 : 0 }} />
            <span className="shrink-0 text-2xl font-semibold tabular-nums">{number(value)}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
