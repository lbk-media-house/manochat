import { db, events, accounts } from '@/lib/db';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getBoss, QUEUE_PROCESS_EVENT } from '@/lib/queue/boss';
import { redirect } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Play } from 'lucide-react';

export function Demo() {
  async function simulate(data:FormData) {
    'use server';
    if (process.env.MANOCHAT_MODE !== 'demo' || !(await getServerSession(authOptions))?.user) throw new Error('Acesso restrito');
    const [account] = await db.select().from(accounts).limit(1);
    const rawText = String(data.get('text') || '').trim();
    if (account?.igUserId !== 'demo' || !rawText || rawText.length>500) throw new Error('Simulação inválida');
    const [event] = await db.insert(events).values({accountId:account.id, eventType:'comment',rawText,
      fromUsername:'visitante',fromIgUserId:crypto.randomUUID(),metaObjectId:'exemplo',metaEventId:crypto.randomUUID(),
      status:'pending', rawPayload:{}}).returning();
    const boss = await getBoss();
    await boss.send(QUEUE_PROCESS_EVENT,{eventId:event.id});
    redirect('/events');
  }
  return <Card className="p-5 gap-3">
    <h2 className="font-semibold text-brand-ink">Simule um comentário</h2>
    <p className="text-sm text-muted-foreground text-pretty">Experimente a palavra “guia” ou uma regra que você criou. Confira o resultado em Eventos depois de atualizar a página.</p>
    <form action={simulate} className="flex flex-wrap items-center gap-3">
      <Label htmlFor="text" className="sr-only">Comentário fictício</Label>
      <Input id="text" name="text" defaultValue="guia" required maxLength={500} className="flex-1 min-w-32" />
      <Button type="submit"><Play/> Simular comentário</Button>
    </form>
  </Card>;
}
