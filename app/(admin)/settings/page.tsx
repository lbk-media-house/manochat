import { db, accounts, settings, users } from '@/lib/db';
import { formatDateTime } from '@/lib/format-date';
import { tokenRefreshEnabled } from '@/lib/ig/connection';
import { eq, sql } from 'drizzle-orm';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { Settings as SettingsIcon, AtSign, Sliders, ShieldOff } from 'lucide-react';
import { updateSettings, rotateToken, revokeToken } from './actions';
import { TestVisitors } from '@/components/test-visitors';
import { SecuritySection } from '@/components/security-section';
import { Textarea } from '@/components/ui/textarea';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { IntentModeField, ReviewPhrases } from '@/components/intent-settings';
import { accountIntentMode } from '@/lib/intent/gate';
import { redirect } from 'next/navigation';
import { Label } from '@/components/ui/label';

export const dynamic = 'force-dynamic';

export default async function SettingsPage({searchParams}: {searchParams:Promise<{connection?:string; saved?:string}>}) {
  const { connection, saved } = await searchParams;
  const [acc] = await db.select({
    id: accounts.id, igLogin: accounts.igLogin, igUsername: accounts.igUsername, isActive: accounts.isActive,
    tokenExpiresAt: accounts.tokenExpiresAt,
    visitors: accounts.testVisitorIds, replies: accounts.testReplies, revision: accounts.testRevision,
    expired: sql<boolean>`coalesce(${accounts.tokenExpiresAt} <= now(), false)`,
    overdue: sql<boolean>`coalesce(${accounts.tokenExpiresAt} <= now() + interval '3 days',
      ${accounts.updatedAt} < now() - interval '30 hours')`
  }).from(accounts).limit(1);
  if (!acc) return <p>Nenhuma conta cadastrada. Execute o instalador.</p>;
  const automatic = tokenRefreshEnabled();
  const { expired, overdue } = acc;
  const [s] = await db.select().from(settings).where(eq(settings.accountId, acc.id)).limit(1);

  const session = await getServerSession(authOptions);
  let totpEnabled = false;
  let backupRemaining = 0;
  if (session?.user?.email) {
    const [u] = await db.select().from(users).where(eq(users.email, session.user.email)).limit(1);
    if (u) {
      totpEnabled = u.totpEnabled;
      backupRemaining = u.totpBackupCodes?.length ?? 0;
    }
  }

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
    redirect('/settings?saved=ok');
  }

  async function saveToken(formData: FormData) {
    'use server';
    const t = formData.get('token')?.toString();
    if (!t) return;
    try { await rotateToken(acc.id, t); }
    catch { redirect('/settings?connection=failed'); }
    redirect('/settings?connection=ok');
  }

  async function doRevoke() {
    'use server';
    await revokeToken(acc.id);
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-xl font-semibold flex items-center gap-2"><SettingsIcon className="w-5 h-5 text-muted-foreground" /> Configurações</h1>

      {process.env.MANOCHAT_MODE === 'test' && acc.visitors !== null && (
        <TestVisitors key={acc.revision} accountId={acc.id} active={acc.isActive} visitors={acc.visitors} replies={acc.replies} revision={acc.revision} />
      )}

      <Card className="gap-4 p-6">
        <h2 className="font-semibold flex items-center gap-2"><AtSign className="w-4 h-4 text-muted-foreground" /> Conta Instagram</h2>
        <p className="text-sm break-words">@{acc.igUsername} / {!acc.isActive ? 'Desativada' : expired ? 'Acesso vencido' : 'Ativa'}</p>
        {process.env.MANOCHAT_MODE === 'demo' ? <p>Você está em uma demonstração local. Nenhuma mensagem sai desta instalação.</p> : <>
          {acc.isActive && !expired && (
            <p className="text-sm text-pretty">
              {acc.igLogin === 'unified' ? 'Login unificado. Token de usuário do sistema com troca manual.'
                : automatic ? 'Renovação automática ativada.' : 'Renovação manual. Troque o token antes do vencimento.'}{' '}
              {acc.tokenExpiresAt ? `Validade confirmada até ${formatDateTime(acc.tokenExpiresAt)} (São Paulo).`
                : automatic ? 'A primeira renovação confirma a validade do token.' : 'Confira a validade no painel da Meta.'}
            </p>
          )}
          {acc.isActive && (expired || (automatic && overdue)) && (
            <p role="alert" className="text-destructive text-sm text-pretty">
              {expired ? 'O token venceu. Gere outro na Meta e conecte a mesma conta.'
                : 'A renovação ainda não foi confirmada. Confira as permissões e a validade do token na Meta.'}
            </p>
          )}
          {connection === 'failed' && <p role="alert" className="text-destructive">O token não foi aceito. Confira a conta e as permissões na Meta.</p>}
          {connection === 'ok' && <p role="status">Token atualizado para esta conta.</p>}
          <form action={saveToken} className="flex flex-wrap gap-2">
            <Label htmlFor="token">Novo token da conta</Label>
            <Input id="token" name="token" type="password" autoComplete="off" required />
            <Button type="submit">Validar e conectar</Button>
          </form>
          <form action={doRevoke}>
            <Button type="submit" variant="outline" disabled={!acc.isActive}><ShieldOff/> Desconectar localmente</Button>
            <p className="mt-2 text-sm">Isso interrompe os envios. Para revogar o acesso também no Instagram, remova a integração na Meta.</p>
          </form>
        </>}
      </Card>
      <SecuritySection enabled={totpEnabled} remainingBackupCodes={backupRemaining} />

      <Card className="gap-0 p-6">
        <form action={saveSettings} className="space-y-4">
          <h2 className="font-semibold flex items-center gap-2"><Sliders className="w-4 h-4 text-muted-foreground" /> Comportamento global</h2>
          <div className="space-y-1.5">
            <Label htmlFor="cooldown">Intervalo por pessoa (horas)</Label>
            <Input id="cooldown" name="cooldown" type="number" min="0" max="720" defaultValue={s?.globalUserCooldownH ?? ''} placeholder="Desligado" className="w-32" />
            <p className="text-sm text-pretty text-muted-foreground">O intervalo vale para todas as regras. Use zero ou deixe em branco para desativar.</p>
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
