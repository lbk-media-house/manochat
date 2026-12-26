import { asc, sql } from 'drizzle-orm';
import { InviteForm } from '@/components/invite-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { db, invites, users } from '@/lib/db';
import { formatDate } from '@/lib/format-date';
import { roleNames } from '@/lib/role-names';
import { adminPage } from '@/lib/session';
import { cancelInvite, updateMember } from './actions';

export const dynamic = 'force-dynamic';

export default async function TeamPage() {
  const me = await adminPage();
  const [team, pending] = await Promise.all([
    db.select({ id: users.id, name: users.name, email: users.email, role: users.role, protected: users.totpEnabled }).from(users).orderBy(asc(users.createdAt), asc(users.id)),
    db.select({ id: invites.id, email: invites.email, role: invites.role, expiresAt: invites.expiresAt, expired: sql<boolean>`${invites.expiresAt} <= now()` })
      .from(invites).orderBy(asc(invites.createdAt), asc(invites.id))
  ]);
  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Equipe</h1>
        <p className="text-sm text-pretty text-muted-foreground">Cada pessoa entra com o próprio e-mail e senha. Quem sai perde o acesso na hora, e os convites e as chaves de leitura que criou deixam de valer. O mesmo vale para quem deixa a administração.</p>
      </div>
      <InviteForm />
      {pending.length > 0 && (
        <Card className="gap-2 p-5 sm:p-6">
          <h2 className="font-semibold">Convites abertos</h2>
          <ul className="divide-y divide-border">
            {pending.map(item => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium [overflow-wrap:anywhere]">{item.email}</p>
                  <p className="text-sm text-balance text-muted-foreground">{roleNames[item.role]}. {item.expired ? 'Venceu' : 'Vence'} em {formatDate(item.expiresAt)}.</p>
                </div>
                <form action={cancelInvite.bind(null, item.id)}>
                  <Button type="submit" size="sm" variant="outline" aria-label={'Cancelar o convite de ' + item.email}>Cancelar</Button>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card className="gap-2 p-5 sm:p-6">
        <h2 className="font-semibold">Pessoas com acesso</h2>
        <ul className="divide-y divide-border">
          {team.map(({ id, name, email, role, protected: twoSteps }) => {
            const next = role === 'admin' ? 'member' : 'admin';
            return (
              <li key={id} className="space-y-2 py-3">
                <div className="space-y-0.5">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium [overflow-wrap:anywhere]">{name || email}<Badge variant={role === 'admin' ? 'secondary' : 'outline'}>{roleNames[role]}</Badge></p>
                  <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{email}</p>
                  <p className="text-sm text-balance text-muted-foreground">{twoSteps ? 'Usa a verificação em duas etapas' : 'Sem verificação em duas etapas'}</p>
                </div>
                {id === me.id ? <p className="text-sm text-muted-foreground">Este é o seu acesso.</p> : (
                  <div className="flex flex-wrap gap-2">
                    <form action={updateMember.bind(null, id, next)}>
                      <Button type="submit" size="sm" variant="outline" aria-label={`Passar ${email} para ${roleNames[next]}`}>Passar para {roleNames[next]}</Button>
                    </form>
                    <form action={updateMember.bind(null, id, null)}>
                      <Button type="submit" size="sm" variant="outline" aria-label={'Remover o acesso de ' + email}>Remover acesso</Button>
                    </form>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
