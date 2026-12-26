import { db, accounts, settings, users } from '@/lib/db';
import { formatDateTime } from '@/lib/format-date';
import { tokenRefreshEnabled } from '@/lib/ig/connection';
import { loginId } from '@/lib/ig/oauth';
import { asc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { selectedAccount } from '@/lib/accounts';
import { currentUser } from '@/lib/session';
import { Settings as SettingsIcon, AtSign, Sliders, ShieldOff, KeyRound, Plus, RefreshCw, Users } from 'lucide-react';
import { updateSettings, rotateToken, revokeToken, subscribe } from './actions';
import { TestVisitors } from '@/components/test-visitors';
import { InstagramLogin } from '@/components/instagram-login';
import { NoAccount } from '@/components/no-account';
import { SecuritySection } from '@/components/security-section';
import { Textarea } from '@/components/ui/textarea';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { IntentModeField, ReviewPhrases } from '@/components/intent-settings';
import { accountIntentMode } from '@/lib/intent/gate';
import { redirect } from 'next/navigation';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function SettingsPage({searchParams}: {searchParams:Promise<{account?:string; connection?:string; subscription?:string; saved?:string}>}) {
  const { account: wanted, connection, subscription, saved } = await searchParams;
  const user = await currentUser();
  const [me] = user ? await db.select().from(users).where(eq(users.id, user.id)) : [];
  if (!me) redirect('/login');
  const security = <SecuritySection enabled={me.totpEnabled} remainingBackupCodes={me.totpBackupCodes?.length ?? 0} />;
  if (me.role !== 'admin') return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-xl font-semibold flex items-center gap-2"><SettingsIcon className="w-5 h-5 text-muted-foreground" /> Configurações</h1>
      <p className="text-sm text-pretty text-muted-foreground">As contas e os ajustes de envio ficam com quem administra o painel.</p>
      {security}
    </div>
  );
  const all = await db.select({
    id: accounts.id, igLogin: accounts.igLogin, igUsername: accounts.igUsername, isActive: accounts.isActive,
    tokenExpiresAt: accounts.tokenExpiresAt,
    visitors: accounts.testVisitorIds, replies: accounts.testReplies, revision: accounts.testRevision,
    expired: sql<boolean>`coalesce(${accounts.tokenExpiresAt} <= now(), false)`,
    overdue: sql<boolean>`coalesce(${accounts.tokenExpiresAt} <= now() + interval '3 days',
      ${accounts.updatedAt} < now() - interval '30 hours')`,
    confirmed: sql<boolean>`coalesce(${accounts.validatedAt} > now() - interval '90 minutes', false)`
  }).from(accounts).orderBy(asc(accounts.createdAt), asc(accounts.id));
  const { selected } = await selectedAccount();
  const acc = all.find(a => a.id === wanted) ?? all.find(a => a.id === selected?.id) ?? all[0];
  const team = <>
    <Card className="flex-row flex-wrap items-center justify-between gap-3 p-6">
      <div className="min-w-0 flex-1 basis-56 space-y-1">
        <h2 className="font-semibold flex items-center gap-2"><Users className="w-4 h-4 text-muted-foreground" /> Equipe</h2>
        <p className="text-sm text-pretty text-muted-foreground">Convide pessoas e escolha o que cada uma pode mudar.</p>
      </div>
      <Button nativeButton={false} size="sm" variant="outline" render={<Link href="/settings/team" />}>Ver equipe</Button>
    </Card>
    <Card className="flex-row flex-wrap items-center justify-between gap-3 p-6">
      <div className="min-w-0 flex-1 basis-56 space-y-1">
        <h2 className="font-semibold flex items-center gap-2"><KeyRound className="w-4 h-4 text-muted-foreground" /> Chaves de leitura</h2>
        <p className="text-sm text-pretty text-muted-foreground">Ligue relatórios e assistentes de IA às regras e métricas.</p>
      </div>
      <Button nativeButton={false} size="sm" variant="outline" render={<Link href="/settings/keys" />}>Ver chaves</Button>
    </Card>
  </>;
  if (!acc) return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-xl font-semibold flex items-center gap-2"><SettingsIcon className="w-5 h-5 text-muted-foreground" /> Configurações</h1>
      <NoAccount />
      {security}
      {team}
    </div>
  );
  const live = process.env.MANOCHAT_MODE === 'live';
  const here = '/settings?account=' + acc.id;
  const automatic = tokenRefreshEnabled();
  const login = loginId() !== null;
  const { expired, overdue } = acc;
  const [s] = await db.select().from(settings).where(eq(settings.accountId, acc.id)).limit(1);

  async function saveSettings(formData: FormData) {
    'use server';
    const cooldown = formData.get('cooldown')?.toString();
    const rawWindow = parseInt((formData.get('conversationWindowH') as string) ?? '');
    const conversationWindowH = Number.isFinite(rawWindow) ? Math.min(168, Math.max(1, rawWindow)) : 24;
    await updateSettings(acc.id, {
      globalUserCooldownH: cooldown ? parseInt(cooldown) : null,
      defaultReplyText: formData.get('defaultReply')?.toString() || null,
      intentMode: formData.get('intentMode'),
      reviewPhrases: formData.get('reviewPhrases'),
      conversationWindowH
    });
    redirect(here + '&saved=ok');
  }

  async function saveToken(formData: FormData) {
    'use server';
    const t = formData.get('token')?.toString();
    if (!t) return;
    try { await rotateToken(acc.id, t); }
    catch { redirect(here + '&connection=failed'); }
    redirect(here + '&connection=ok');
  }

  async function doRevoke() {
    'use server';
    await revokeToken(acc.id);
  }

  async function doSubscribe() {
    'use server';
    redirect(here + '&subscription=' + (await subscribe(acc.id) ? 'ok' : 'failed'));
  }

  const state = (a: typeof acc) => !a.isActive ? 'Desativada' : a.expired ? 'Acesso vencido' : live && !a.confirmed ? 'Sem confirmação recente' : 'Ativa';

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-xl font-semibold flex items-center gap-2"><SettingsIcon className="w-5 h-5 text-muted-foreground" /> Configurações</h1>

      {process.env.MANOCHAT_MODE === 'test' && acc.visitors !== null && (
        <TestVisitors key={acc.revision} accountId={acc.id} active={acc.isActive} visitors={acc.visitors} replies={acc.replies} revision={acc.revision} />
      )}

      {live && (
        <Card className="gap-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">Contas conectadas</h2>
            <Button nativeButton={false} size="sm" variant="outline" render={<Link href="/settings/connect" />}><Plus/> Conectar contas</Button>
          </div>
          <ul className="divide-y divide-border text-sm">
            {all.map(a => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <Link href={'/settings?account=' + a.id} aria-current={a.id === acc.id ? 'true' : undefined}
                  className={cn('min-w-0 text-xs [overflow-wrap:anywhere] sm:text-sm', a.id === acc.id ? 'font-medium' : 'text-muted-foreground hover:text-foreground')}>@{a.igUsername}</Link>
                <Badge variant={!a.isActive ? 'outline' : a.expired ? 'destructive' : 'secondary'}>{state(a)}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="gap-4 p-6">
        <h2 className="font-semibold flex items-center gap-2"><AtSign className="w-4 h-4 text-muted-foreground" /> Conta Instagram</h2>
        <p className="text-sm break-words">@{acc.igUsername} / {state(acc)}</p>
        {process.env.MANOCHAT_MODE === 'demo' ? <p>Você está em uma demonstração local. Nenhuma mensagem sai desta instalação.</p> : <>
          {acc.isActive && !expired && (
            <p className="text-sm text-pretty">
              {acc.igLogin === 'unified' ? 'Login unificado. O token não é renovado automaticamente.'
                : automatic ? 'Renovação automática ativada.' : 'Renovação manual. Troque o token antes do vencimento.'}{' '}
              {acc.tokenExpiresAt ? `Validade confirmada até ${formatDateTime(acc.tokenExpiresAt)} (São Paulo).`
                : automatic ? 'A primeira renovação confirma a validade do token.' : 'Confira a validade no painel da Meta.'}
            </p>
          )}
          {acc.isActive && (expired || (automatic && overdue)) && (
            <p role="alert" className="text-destructive text-sm text-pretty">
              {expired ? login ? 'O acesso venceu. Reconecte com o Instagram para voltar a responder.' : 'O token venceu. Gere outro na Meta e conecte a mesma conta.'
                : 'A renovação ainda não foi confirmada. Confira as permissões e a validade do token na Meta.'}
            </p>
          )}
          {connection === 'new' && <p role="status" className="text-sm text-pretty">Conexão concluída. Cada conta nova começa sem regras. Crie as palavras-chave dela para responder.</p>}
          {connection === 'inactive' && <p role="alert" className="text-sm text-pretty">Esta conta foi desconectada do painel. Para voltar a usá-la, reconecte por aqui.</p>}
          {login && <InstagramLogin accountId={acc.id} outcome={connection} quiet={acc.isActive && !expired} />}
          {connection === 'failed' && !login && <p role="alert" className="text-destructive">O token não foi aceito. Confira a conta e as permissões na Meta.</p>}
          {connection === 'ok' && <p role="status" className="text-sm">Acesso atualizado para esta conta.</p>}
          <form action={saveToken} className="flex flex-wrap gap-2">
            <Label htmlFor="token">Novo token da conta</Label>
            <Input id="token" name="token" type="password" autoComplete="off" required />
            <Button type="submit" variant={login ? 'outline' : 'default'}>Validar e conectar</Button>
          </form>
          {live && <form action={doSubscribe} className="space-y-2">
            <Button type="submit" variant="outline" disabled={!acc.isActive}><RefreshCw/> Refazer inscrição de eventos</Button>
            {subscription === 'ok' && <p role="status" className="text-sm">A Meta confirmou os eventos desta conta.</p>}
            {subscription === 'failed' && <p role="alert" className="text-destructive text-sm text-pretty">A Meta não confirmou a inscrição. Confira as permissões do token e o webhook do app.</p>}
          </form>}
          <form action={doRevoke}>
            <Button type="submit" variant="outline" disabled={!acc.isActive}><ShieldOff/> Desconectar localmente</Button>
            <p className="mt-2 text-sm">Isso interrompe os envios. Para revogar o acesso também no Instagram, remova a integração na Meta.</p>
          </form>
        </>}
      </Card>
      {security}

      {team}

      <Card className="gap-0 p-6">
        <form key={acc.id} action={saveSettings} className="space-y-4">
          <h2 className="font-semibold flex items-center gap-2"><Sliders className="w-4 h-4 text-muted-foreground" /> {all.length > 1 ? <span className="min-w-0 break-words">Comportamento de @{acc.igUsername}</span> : 'Comportamento global'}</h2>
          <div className="space-y-1.5">
            <Label htmlFor="cooldown">Intervalo por pessoa (horas)</Label>
            <Input id="cooldown" name="cooldown" type="number" min="0" max="720" defaultValue={s?.globalUserCooldownH ?? ''} placeholder="Desligado" className="w-32" />
            <p className="text-sm text-pretty text-muted-foreground">{all.length > 1 ? 'O intervalo vale para todas as regras desta conta.' : 'O intervalo vale para todas as regras.'} Use zero ou deixe em branco para desativar.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="defaultReply">Comentário público padrão</Label>
            <Textarea id="defaultReply" name="defaultReply" rows={2} defaultValue={s?.defaultReplyText ?? ''} placeholder="Usado se a regra não tiver resposta pública" />
          </div>
          <IntentModeField initial={accountIntentMode(s)} />
          <ReviewPhrases initial={s?.reviewPhrases ?? []} />
          <div className="space-y-1.5">
            <Label htmlFor="conversationWindowH">
              Janela de conversa (horas)
            </Label>
            <Input
              id="conversationWindowH"
              name="conversationWindowH"
              type="number"
              min="1"
              max="168"
              defaultValue={s?.conversationWindowH ?? 24}
              className="w-32"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit">Salvar</Button>
            {saved === 'ok' && <p role="status" className="text-sm">Configurações salvas.</p>}
          </div>
        </form>
      </Card>
    </div>
  );
}
