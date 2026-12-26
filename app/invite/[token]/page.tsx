import type { Metadata } from 'next';
import { JoinForm } from '@/components/join-form';
import { Card } from '@/components/ui/card';
import { findInvite } from '@/lib/team';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Convite', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await findInvite(token);
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm gap-4 p-6 sm:p-8">
        <p className="text-2xl font-semibold tracking-tight">Mano<span className="text-brand-ink">Chat</span></p>
        {invite ? <JoinForm code={token} email={invite.email} /> : <>
          <h1 className="font-semibold">Convite indisponível</h1>
          <p className="text-sm text-pretty text-muted-foreground">Ele já foi usado, venceu ou foi cancelado. Peça outro a quem administra o painel.</p>
        </>}
      </Card>
    </main>
  );
}
