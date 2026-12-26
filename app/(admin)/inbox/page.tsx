import Link from 'next/link';
import { MessagesSquare, RefreshCw } from 'lucide-react';
import { NoAccount } from '@/components/no-account';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { selectedAccount } from '@/lib/accounts';
import { formatDateTime } from '@/lib/format-date';
import { inboxAccount, inboxAvailable, inboxProblem, listConversations } from '@/lib/ig/inbox';

export const dynamic = 'force-dynamic';

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ after?: string | string[] }> }) {
  if (!inboxAvailable()) return <p>As conversas do Instagram ficam desativadas nesta instalação de teste.</p>;
  const { after } = await searchParams;
  const { list, selected } = await selectedAccount();
  const account = selected && await inboxAccount(selected.id);
  const result = account && await listConversations(account, typeof after === 'string' ? after : undefined).catch(inboxProblem);
  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-semibold"><MessagesSquare className="size-5 text-muted-foreground" /> Conversas</h1>
        {account && <Button nativeButton={false} size="sm" variant="outline" render={<Link href="/inbox" prefetch={false} />}><RefreshCw /> Atualizar</Button>}
      </div>
      {!list.length && <NoAccount />}
      {list.length > 0 && !selected && <p className="text-sm text-pretty">Escolha uma conta no topo para ver as conversas dela.</p>}
      {selected && !account && <p className="text-sm text-pretty">A conta @{selected.igUsername} está desconectada. Conecte de novo em <Link href={'/settings?account=' + selected.id} className="underline">Configurações</Link>.</p>}
      {typeof result === 'string' && <Card role="alert" className="p-5 text-sm text-pretty">{result}</Card>}
      {account && result && typeof result !== 'string' && <>
        {result.conversations.length === 0 && <p className="text-sm text-pretty">Nenhuma conversa por aqui. Pedidos de mensagem parados há 30 dias não aparecem.</p>}
        {result.conversations.length > 0 && <Card className="gap-0 py-0">
          <ul className="divide-y divide-border">
            {result.conversations.map(({ id, person, updatedAt, messages }) => {
              const last = messages.at(-1);
              return (
                <li key={id}>
                  <Link href={`/inbox/${account.id}/${encodeURIComponent(id)}`} prefetch={false} className="block space-y-0.5 px-5 py-3.5 no-underline transition-colors hover:bg-accent">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-sm font-medium">{person?.username ? '@' + person.username : 'Conversa sem nome'}</span>
                      {updatedAt && <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(updatedAt)}</span>}
                    </span>
                    {last && <span className="block truncate text-sm text-muted-foreground">{last.own ? 'Você: ' : ''}{last.text ?? 'Conteúdo sem texto'}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>}
        {result.next && <Button nativeButton={false} variant="outline" render={<Link href={'/inbox?after=' + encodeURIComponent(result.next)} prefetch={false} />}>Conversas mais antigas</Button>}
      </>}
    </div>
  );
}
