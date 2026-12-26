import { and, eq, isNull, sql } from 'drizzle-orm';
import { accounts, db, events, keywords } from '@/lib/db';
import { decrypt } from '@/lib/crypto';
import { personalize } from '@/lib/dm-text';
import { logger } from '@/lib/logger';
import { findUsername, sendDmToUser } from '@/lib/meta/client';

export async function sendSecondMessage(eventId: string) {
  const [row] = await db.select({
    text: keywords.secondMessage, to: events.fromIgUserId, username: events.fromUsername, from: accounts.igUserId, token: accounts.igAccessToken
  }).from(events).innerJoin(accounts, eq(accounts.id, events.accountId)).innerJoin(keywords, eq(keywords.id, events.matchedKeywordId))
    .where(and(eq(events.id, eventId), eq(events.status, 'matched_sent'), eq(accounts.isActive, true), eq(keywords.isActive, true)));
  if (!row?.text) return;
  // Reserva o envio antes de falar com a Meta. Uma repetição da tarefa não repete a mensagem.
  const claimed = await db.update(events).set({ secondSentAt: new Date() }).where(and(eq(events.id, eventId), isNull(events.secondSentAt))).returning({ id: events.id });
  if (!claimed.length) return;
  try {
    const token = decrypt(row.token);
    const username = row.username ?? (row.text.includes('{username}') ? await findUsername(row.to, token) : null);
    const { messageId } = await sendDmToUser(row.to, personalize(row.text, username), token, row.from);
    await db.update(events).set({ stepMessageIds: sql`array_append(${events.stepMessageIds}, ${messageId})` }).where(eq(events.id, eventId));
  } catch {
    await db.update(events).set({ secondSentAt: null }).where(eq(events.id, eventId));
    logger.warn({ eventId }, 'A segunda mensagem não foi enviada');
  }
}
