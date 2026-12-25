'use server';
import { db, accounts, moderatedMedia, moderationActions } from '@/lib/db';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { findMediaByUrl } from '@/lib/ig/find-media';
import { setCommentHidden } from '@/lib/meta/client';
import { matchingInstallation } from '@/lib/test-visitors';
import { decrypt } from '@/lib/crypto';

async function requireAuth() {
  const s = await getServerSession(authOptions);
  if (!s?.user) throw new Error('unauthorized');
}

export type EnableResult = { ok: true } | { ok: false; error: string };

export async function enableModeration(url: string): Promise<EnableResult> {
  await requireAuth();

  const media = await findMediaByUrl(url);
  if (!media) {
    return { ok: false, error: 'Não achei essa publicação. Confira o link, ou rode a sincronização se o post for recente.' };
  }

  const [acc] = await db.select().from(accounts).limit(1);
  if (!acc) return { ok: false, error: 'Nenhuma conta configurada.' };

  await db.insert(moderatedMedia)
    .values({ mediaId: media.id, accountId: acc.id, enabled: true })
    .onConflictDoUpdate({ target: [moderatedMedia.accountId, moderatedMedia.mediaId], set: { enabled: true } });

  revalidatePath('/moderation');
  return { ok: true };
}

export async function setModerationEnabled(mediaId: string, enabled: boolean) {
  await requireAuth();
  await db.update(moderatedMedia).set({ enabled }).where(eq(moderatedMedia.mediaId, mediaId));
  revalidatePath('/moderation');
}

export async function hideNow(actionId: string) {
  await requireAuth();

  const [action] = await db.select().from(moderationActions).where(eq(moderationActions.id, actionId)).limit(1);
  if (!action) throw new Error('ação não encontrada');
  if (action.hiddenAt && !action.undoneAt) throw new Error('comentário já está oculto');

  const [acc] = await db.select().from(accounts).where(eq(accounts.id, action.accountId)).limit(1);
  if (!acc || !matchingInstallation(acc)) throw new Error('conta não encontrada');
  if (acc.testVisitorIds !== null || process.env.MANOCHAT_MODE === 'test') throw new Error('Moderação desativada em teste');

  await setCommentHidden(action.commentId, true, decrypt(acc.igAccessToken));

  await db.update(moderationActions).set({
    hiddenAt: new Date(),
    hiddenBy: action.verdict === 'ocultado' ? 'ia' : 'humano',
    undoneAt: null
  }).where(eq(moderationActions.id, actionId));

  revalidatePath('/moderation');
}

export async function undoHide(actionId: string) {
  await requireAuth();

  const [action] = await db.select().from(moderationActions).where(eq(moderationActions.id, actionId)).limit(1);
  if (!action) throw new Error('ação não encontrada');

  if (!action.hiddenAt || action.undoneAt) {
    throw new Error('ação não pode ser reexibida');
  }

  const [acc] = await db.select().from(accounts).where(eq(accounts.id, action.accountId)).limit(1);
  if (!acc || !matchingInstallation(acc)) throw new Error('conta não encontrada');
  if (acc.testVisitorIds !== null || process.env.MANOCHAT_MODE === 'test') throw new Error('Moderação desativada em teste');

  await setCommentHidden(action.commentId, false, decrypt(acc.igAccessToken));

  await db.update(moderationActions).set({ undoneAt: new Date() }).where(eq(moderationActions.id, actionId));
  revalidatePath('/moderation');
}
