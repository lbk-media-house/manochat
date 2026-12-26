'use server';
import { db, events } from '@/lib/db';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getBoss, QUEUE_PROCESS_EVENT } from '@/lib/queue/boss';
import { registerTap } from '@/lib/steps';

async function requireAuth() {
  const s = await getServerSession(authOptions);
  if (!s?.user) throw new Error('unauthorized');
}

export async function releaseEvent(eventId: string) {
  await requireAuth();

  const released = await db.update(events).set({
    status: 'pending',
    forceRequested: true,
    decisionReason: null,
    decisionSignals: null,
    processedAt: null
  }).where(and(eq(events.id, eventId), eq(events.status, 'held'))).returning({ id: events.id });

  if (!released.length) throw new Error('evento não está segurado');

  const boss = await getBoss();
  await boss.send(QUEUE_PROCESS_EVENT, { eventId });

  revalidatePath('/events');
}

/** Na demonstração não existe Instagram para tocar no botão. */
export async function simulateTap(eventId: string) {
  await requireAuth();
  if (process.env.MANOCHAT_MODE !== 'demo') throw new Error('Disponível somente na demonstração.');
  const [event] = await db.select().from(events).where(and(eq(events.id, eventId), eq(events.status, 'awaiting_tap')));
  if (!event || !event.step || !await registerTap(db, { ...event, step: event.step })) throw new Error('O evento não aguarda um toque.');
  const boss = await getBoss();
  await boss.send(QUEUE_PROCESS_EVENT, { eventId });
  revalidatePath('/events');
}
