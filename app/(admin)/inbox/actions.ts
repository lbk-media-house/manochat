'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { decrypt } from '@/lib/crypto';
import { replyFits } from '@/lib/dm-text';
import { inboxAccount, inboxProblem, readConversation } from '@/lib/ig/inbox';
import { logger } from '@/lib/logger';
import { MetaError, sendDmToUser } from '@/lib/meta/client';
import { requireUser } from '@/lib/session';

/** Devolve o que impediu o envio, ou null se a Meta confirmou. */
export async function sendReply(accountId: string, conversationId: string, value: string) {
  const { id: userId } = await requireUser();
  const text = z.string().trim().min(1).refine(replyFits).parse(value);
  const account = await inboxAccount(accountId);
  if (!account) return 'Esta conta não está disponível.';
  if (process.env.MANOCHAT_MODE === 'demo') return 'Na demonstração nenhuma mensagem é enviada.';

  // O destinatário e o prazo saem da Meta, nunca do navegador.
  const conversation = await readConversation(account, conversationId).catch(inboxProblem);
  if (typeof conversation === 'string') return conversation;
  if (!conversation?.person) return 'Esta conversa não tem um destinatário único. Responda pelo Instagram.';
  if (conversation.repliesUntil <= new Date()) return 'O prazo de 24 horas para responder por aqui terminou.';
  try {
    await sendDmToUser(conversation.person.id, text, decrypt(account.igAccessToken), account.igUserId);
  } catch (error) {
    // Em uma falha do lado da Meta, a mensagem pode ter saído.
    return error instanceof MetaError && error.httpStatus < 500 ? 'A Meta recusou a mensagem. Tente pelo Instagram.' : 'Não deu para confirmar o envio. Confira a conversa no Instagram antes de repetir.';
  }
  logger.info({ userId }, 'Resposta enviada pelo painel');
  revalidatePath('/inbox', 'layout');
  return null;
}
