import { asc, eq, sql } from 'drizzle-orm';
import { ReadKeyForm } from '@/components/read-key-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { db, readKeys, users } from '@/lib/db';
import { formatDate, formatDateTime } from '@/lib/format-date';
import { panelUrl } from '@/lib/ig/oauth';
import { adminPage } from '@/lib/session';
import { revokeKey } from './actions';

export const dynamic = 'force-dynamic';

export default async function KeysPage() {
  await adminPage();
  const keys = await db.select({
    id: readKeys.id, name: readKeys.name, expiresAt: readKeys.expiresAt, lastUsedAt: readKeys.lastUsedAt, creator: sql<string | null>`coalesce(${users.name}, ${users.email})`, expired: sql<boolean>`${readKeys.expiresAt} <= now()`
  }).from(readKeys).leftJoin(users, eq(users.id, readKeys.createdBy)).orderBy(asc(readKeys.createdAt), asc(readKeys.id));
  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Chaves de leitura</h1>
        <p className="text-sm text-pretty text-muted-foreground">
          Dão a outro sistema ou a um assistente de IA acesso às contas, regras e métricas. Com elas não dá para mudar uma regra, enviar mensagens nem ver quem escreveu.
        </p>
      </div>
      <ReadKeyForm mcp={panelUrl('/api/mcp').href} rest={panelUrl('/api/v1/').href} />
      {keys.length > 0 && (
        <Card className="gap-2 p-5 sm:p-6">
          <h2 className="font-semibold">Chaves criadas</h2>
          <ul className="divide-y divide-border">
            {keys.map(key => (
              <li key={key.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium [overflow-wrap:anywhere]">{key.name}{key.expired && <Badge variant="destructive">Vencida</Badge>}</p>
                  <p className="text-sm text-balance text-muted-foreground">
                    {key.expired ? 'Venceu' : 'Vence'} em {formatDate(key.expiresAt)}. {key.creator ? `Criada por ${key.creator}. ` : 'Sem autoria registrada. '}{key.lastUsedAt ? `Último uso em ${formatDateTime(key.lastUsedAt)}.` : 'Ainda não foi usada.'}
                  </p>
                </div>
                <form action={revokeKey.bind(null, key.id)}>
                  <Button type="submit" size="sm" variant="outline" aria-label={'Revogar a chave ' + key.name}>Revogar</Button>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
