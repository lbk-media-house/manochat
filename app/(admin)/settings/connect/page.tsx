import { redirect } from 'next/navigation';
import { ConnectAccounts } from '@/components/connect-accounts';
import { InstagramLogin } from '@/components/instagram-login';
import { Card } from '@/components/ui/card';
import { instagramLogin } from '@/lib/ig/login';
import { loginId } from '@/lib/ig/oauth';
import { adminPage } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ login?: string }> }) {
  await adminPage();
  if (process.env.MANOCHAT_MODE !== 'live') redirect('/settings');
  const { login } = await searchParams;
  const unified = instagramLogin() === 'unified';
  const token = <ConnectAccounts unified={unified} />;
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-xl font-semibold">Conectar contas</h1>
      {loginId() ? <>
        <Card className="gap-4 p-5 text-sm text-pretty sm:p-6">
          <p className="text-muted-foreground">
            {unified ? 'Entre na Meta e escolha as contas que o ManoChat deve atender. As que você autorizar entram no painel.'
              : 'Entre na conta profissional que deseja incluir e confirme as permissões. Cada login conecta uma conta.'}
          </p>
          <InstagramLogin outcome={login} />
        </Card>
        <details className="space-y-3 text-sm">
          <summary className="w-fit cursor-pointer text-muted-foreground">Usar um token gerado na Meta</summary>
          {token}
        </details>
      </> : token}
    </div>
  );
}
