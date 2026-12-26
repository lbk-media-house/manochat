import Link from 'next/link';
import { AtSign } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { currentUser } from '@/lib/session';

/** Mostrado no lugar do que depende de uma conta, até a primeira ser conectada. */
export async function NoAccount() {
  const admin = (await currentUser())?.role === 'admin';
  return (
    <Card className="max-w-2xl gap-4 p-5 sm:p-6">
      <div className="space-y-1">
        <h2 className="font-semibold">Conecte a primeira conta do Instagram</h2>
        <p className="text-sm text-pretty text-muted-foreground">
          {admin ? 'Autorize uma conta profissional para o ManoChat ler os comentários e responder por mensagem. Nada é enviado antes de você criar uma regra.'
            : 'O painel começa a funcionar quando uma pessoa da administração conectar a conta.'}
        </p>
      </div>
      {admin && <Button nativeButton={false} className="w-fit" render={<Link href="/settings/connect" />}><AtSign /> Conectar conta</Button>}
    </Card>
  );
}
