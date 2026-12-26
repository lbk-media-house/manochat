import Link from 'next/link';
import { CircleAlert, CircleCheck, Stethoscope } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, formatDateTime } from '@/lib/format-date';
import { recoveryEnabled } from '@/lib/ig/recover';
import { readHealth, recentFailures, recoveredToday } from '@/lib/health';

export const dynamic = 'force-dynamic';

const DETAILS: Record<string, string> = { 'token invalid': 'O token não foi aceito' };
const plural = (count: number, one: string, many: string) => count.toLocaleString('pt-BR') + ' ' + (count === 1 ? one : many);

function Check({ ok, name, children }: { ok: boolean; name: string; children: React.ReactNode }) {
  const Icon = ok ? CircleCheck : CircleAlert;
  return (
    <li className="flex gap-3 py-3">
      <Icon className={'mt-0.5 size-4 shrink-0 ' + (ok ? 'text-accent-foreground' : 'text-destructive')} aria-label={ok ? 'Certo' : 'Atenção'} />
      <div className="min-w-0"><p className="font-medium break-words">{name}</p><p className="text-sm text-pretty text-muted-foreground">{children}</p></div>
    </li>
  );
}

type Account = Awaited<ReturnType<typeof readHealth>>['accounts'][number];

function accountState({ problem, expiresAt, validatedAt }: Account) {
  if (problem === 'mismatch') return 'A conta foi conectada em outra configuração de modo ou de login. Confira o ambiente da instalação.';
  if (problem === 'expired') return `O acesso venceu em ${formatDate(expiresAt!)}. Conecte a conta de novo.`;
  if (problem === 'unconfirmed') return `A Meta não confirma a conta ${validatedAt ? 'desde ' + formatDateTime(validatedAt) : 'ainda'}. Confira o token e as permissões.`;
  // Sem vencimento conhecido, a confirmação periódica é o sinal de que o acesso vale.
  if (expiresAt && expiresAt.getTime() < Date.now() + 7 * 86400000) return `O acesso vence em ${formatDate(expiresAt)}. Renove antes dessa data.`;
  return validatedAt ? 'Confirmada pela Meta em ' + formatDateTime(validatedAt) + '.' : 'Conta da demonstração.';
}

export default async function StatusPage() {
  const [health, failures, recovered] = await Promise.all([readHealth(), recentFailures(), recoveredToday()]);
  const { worker, queue, sending, accounts } = health;
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="flex items-center gap-2 text-xl font-semibold"><Stethoscope className="size-5 text-muted-foreground" /> Diagnóstico</h1>

      <Card className="gap-2 p-5">
        <h2 className="font-medium">{health.waiting && health.ok ? 'Falta conectar uma conta' : health.ok ? 'Tudo funcionando' : 'Precisa de atenção'}</h2>
        <ul className="divide-y divide-border">
          <Check ok={worker.ok} name="Processamento">
            {worker.ok ? 'Ativo. Último sinal em ' + formatDateTime(worker.at!) + '.'
              : worker.at ? `O processamento parou. Último sinal em ${formatDateTime(worker.at)}. Veja os registros do serviço worker.`
                : 'O processamento ainda não começou. Veja se o serviço worker está ligado.'}
          </Check>
          <Check ok={queue.ok} name="Fila">
            {queue.ok ? 'Nenhum pedido parado.' : `${plural(queue.stuck, 'pedido parado', 'pedidos parados')} na fila há mais de 15 minutos.`}
          </Check>
          <Check ok={sending.ok} name="Envios">
            {sending.failures ? plural(sending.failures, 'falha', 'falhas') + ' de envio na última hora.' : 'Nenhuma falha na última hora.'}
          </Check>
          {process.env.MANOCHAT_MODE === 'live' && (
            <Check ok name="Comentários sem aviso da Meta">
              {!recoveryEnabled() ? <>A busca está desligada. Para ligar, defina no ambiente da instalação: <code className="block text-xs">MANOCHAT_RECOVER_COMMENTS=on</code></>
                : recovered ? `A busca encontrou ${plural(recovered, 'comentário', 'comentários')} nas últimas 24 horas. Se o número crescer, confira a assinatura do webhook no app da Meta.` : 'Nenhum nas últimas 24 horas.'}
            </Check>
          )}
          {accounts.map(account => (
            <Check key={account.id} ok={!account.problem} name={'@' + account.igUsername}>
              {accountState(account)} <Link href={'/settings?account=' + account.id} className="underline">Abrir configurações</Link>
            </Check>
          ))}
          {health.waiting && !health.ready && <Check ok={false} name="App da Meta">Falta o ID, o segredo ou o verificador do app no ambiente da instalação. Sem eles, nenhuma conta conecta.</Check>}
          {!accounts.length && <Check ok={false} name="Contas">{health.waiting ? 'Nenhuma conta conectada.' : 'Nenhuma conta ativa.'} <Link href="/settings" className="underline">Abrir configurações</Link></Check>}
        </ul>
      </Card>

      <Card className="gap-3 p-5">
        <h2 className="font-medium">Falhas dos últimos 7 dias</h2>
        {failures.length ? (
          <>
            <Table>
              <TableHeader><TableRow><TableHead className="px-0">Quando</TableHead><TableHead className="hidden sm:table-cell">Conta</TableHead><TableHead>Motivo</TableHead></TableRow></TableHeader>
              <TableBody>
                {failures.map(failure => (
                  <TableRow key={failure.id}>
                    <TableCell className="px-0 text-muted-foreground tabular-nums">{failure.at ? formatDateTime(failure.at) : '-'}
                      <span className="block max-w-32 truncate sm:hidden">@{failure.account}</span></TableCell>
                    <TableCell className="hidden max-w-36 truncate sm:table-cell" title={'@' + failure.account}>@{failure.account}</TableCell>
                    <TableCell className="whitespace-normal">{DETAILS[failure.detail ?? ''] ?? failure.detail ?? '-'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Link href="/events?status=matched_failed&range=7d" className="w-fit text-sm underline">Ver nos eventos</Link>
          </>
        ) : <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma falha no período</p>}
      </Card>
    </div>
  );
}
