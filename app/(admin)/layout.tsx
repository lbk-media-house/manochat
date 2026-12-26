import { accounts, db } from '@/lib/db';
import { Providers } from '../providers';
import { Nav } from '@/components/nav';
import { AccountSwitcher } from '@/components/account-select';
import { selectedAccount } from '@/lib/accounts';

import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await getServerSession(authOptions))?.user) redirect('/login');
  const testing = process.env.MANOCHAT_MODE === 'test';
  const [policy] = testing ? await db.select({ replies: accounts.testReplies }).from(accounts).limit(1) : [];
  const { list, selected } = await selectedAccount();
  // Mantém a sessão renovada durante o uso. Fora do painel, o visitante não recebe cookies.
  return (
    <Providers><div className="min-h-screen bg-background">
      {process.env.MANOCHAT_MODE === 'demo' && <div className="bg-secondary px-4 py-2 text-center text-xs text-secondary-foreground">Demonstração local sem envios reais</div>}
      {testing && <div className="bg-secondary px-4 py-2 text-center text-sm text-secondary-foreground text-pretty">
        <a href="/settings#visitors" className="underline">Modo de teste</a>
        {policy?.replies ? ' · DMs reais para visitantes autorizados' : ' · Envios desativados'}
      </div>}
      <Nav />
      <AccountSwitcher accounts={list} selected={selected?.id ?? null} />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6">{children}</main>
    </div></Providers>
  );
}
