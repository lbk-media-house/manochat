import { Nav } from '@/components/nav';

import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await getServerSession(authOptions))?.user) redirect('/login');
  return (
    <div className="min-h-screen bg-background">
      {process.env.MANOCHAT_MODE === 'demo' && <div className="bg-secondary px-4 py-2 text-center text-xs text-secondary-foreground">Demonstração local sem envios reais</div>}
      <Nav />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6">{children}</main>
    </div>
  );
}
