import { redirect } from 'next/navigation';
import { ConnectAccounts } from '@/components/connect-accounts';
import { instagramLogin } from '@/lib/ig/login';

export const dynamic = 'force-dynamic';

export default function ConnectPage() {
  if (process.env.MANOCHAT_MODE !== 'live') redirect('/settings');
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-xl font-semibold">Conectar contas</h1>
      <ConnectAccounts unified={instagramLogin() === 'unified'} />
    </div>
  );
}
