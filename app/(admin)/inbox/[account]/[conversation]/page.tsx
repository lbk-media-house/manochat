import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { ReplyForm } from '@/components/reply-form';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatDateTime } from '@/lib/format-date';
import { inboxAccount, inboxProblem, readConversation } from '@/lib/ig/inbox';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function ConversationPage({ params }: { params: Promise<{ account: string; conversation: string }> }) {
  const path = await params;
  const account = await inboxAccount(path.account);
  if (!account) notFound();
  const id = decodeURIComponent(path.conversation);
  const conversation = await readConversation(account, id).catch(inboxProblem);
  if (!conversation) notFound();
  const open = typeof conversation !== 'string' && conversation.person && conversation.repliesUntil > new Date();
  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Button nativeButton={false} size="icon-sm" variant="ghost" aria-label="Voltar para as conversas" render={<Link href="/inbox" prefetch={false} />}><ArrowLeft /></Button>
          <h1 className="min-w-0 text-xl font-semibold [overflow-wrap:anywhere]">{typeof conversation !== 'string' && conversation.person?.username ? '@' + conversation.person.username : 'Conversa'}</h1>
        </div>
        <Button nativeButton={false} size="sm" variant="outline" render={<Link href={`/inbox/${account.id}/${encodeURIComponent(id)}`} prefetch={false} />}><RefreshCw /> Atualizar</Button>
      </div>
      {typeof conversation === 'string' ? <Card role="alert" className="p-5 text-sm text-pretty">{conversation}</Card> : (
        <Card className="gap-5 p-5">
          <p className="text-sm text-pretty text-muted-foreground">Conversa com a conta @{account.igUsername}. A Meta mostra as 20 mensagens mais recentes.</p>
          <ol className="space-y-3">
            {conversation.messages.map(message => (
              <li key={message.id} className={cn('flex flex-col gap-1', message.own ? 'items-end' : 'items-start')}>
                <span className="sr-only">{message.own ? 'Você' : 'A outra pessoa'} disse:</span>
                <p className={cn('max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]', message.own ? 'bg-secondary text-secondary-foreground' : 'bg-muted', !message.text && 'italic')}>
                  {message.text ?? 'Conteúdo sem texto. Abra no Instagram para ver.'}
                </p>
                <time dateTime={message.at.toISOString()} className="text-xs text-muted-foreground">{formatDateTime(message.at)}</time>
              </li>
            ))}
          </ol>
          {open ? <ReplyForm accountId={account.id} conversationId={id} until={formatDateTime(conversation.repliesUntil)} /> : (
            <p className="border-t border-border pt-4 text-sm text-pretty text-muted-foreground">
              {conversation.person ? 'A Meta só aceita resposta por aqui até 24 horas depois da última mensagem da pessoa. Para continuar, use o Instagram.' : 'Esta conversa não tem um destinatário único. Responda pelo Instagram.'}
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
