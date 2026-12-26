import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { db, events, type Step, type Transaction } from '@/lib/db';

/** O botão enviado ainda pode receber uma resposta. */
export const TAPPABLE = ['awaiting_tap', 'matched_failed', 'rate_limited'];

type Tap = { id: string; accountId: string; fromIgUserId: string; step: Step };

/** Devolve o evento à fila. Vale uma vez por botão enviado e só para quem o recebeu. Uma falha ou uma pausa da Meta também
 * aceitam o toque, que prova a chegada do botão mesmo sem confirmação e pede de novo o que não foi entregue. */
export async function registerTap(tx: Transaction | typeof db, { id, accountId, fromIgUserId, step }: Tap) {
  const rows = await tx.update(events).set({ status: 'pending', step, tappedAt: new Date(), processedAt: null }).where(and(
    eq(events.id, id), eq(events.accountId, accountId), eq(events.fromIgUserId, fromIgUserId),
    inArray(events.status, TAPPABLE), isNotNull(events.matchedKeywordId),
    // O botão do convite não responde ao pedido para seguir, que veio depois.
    step === 'opening' ? sql`${events.step} is distinct from 'follow'` : undefined
  )).returning({ id: events.id });
  return rows.length === 1;
}
