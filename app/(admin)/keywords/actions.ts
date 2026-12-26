'use server';
import { db, keywords } from '@/lib/db';
import { button, dmMessage, messageFits, replyText, steps, term } from '@/lib/api/keyword-input';
import { MAX_BUTTONS } from '@/lib/dm-text';
import { saveButtons } from '@/lib/links';
import { NEXT_POST } from '@/lib/next-post';
import { intentModes } from '@/lib/intent/types';
import { z } from 'zod';
import { eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { belongsToOther, findMediaByUrl } from '@/lib/ig/find-media';

const rule = z.object({
  intentMode: z.enum(intentModes).nullable(),
  primaryTerm: term,
  variations: z.array(term).max(100),
  dmMessage,
  buttons: z.array(button.extend({ id: z.string().uuid().optional() })).max(MAX_BUTTONS).default([]),
  replyText,
  isActive: z.boolean(),
  fuzzyEnabled: z.boolean(),
  mediaId: z.string().max(128).nullable(),
  ...steps
}).strict();
const columns = <T extends Pick<z.infer<typeof rule>, 'opening' | 'follow' | 'second'>>({ opening, follow, second, ...values }: T) => ({
  ...values,
  openingMessage: opening?.message ?? null, openingButton: opening?.button ?? null,
  followMessage: follow?.message ?? null, followButton: follow?.button ?? null,
  secondMessage: second?.message ?? null, secondDelayMin: second?.delayMin ?? 0
});
const newRule = rule.extend({ accountId: z.string().uuid() }).superRefine(messageFits);
// Entre a abertura do formulário e o salvamento, o worker pode ter prendido a regra a uma publicação.
const savedRule = rule.extend({ wasWaiting: z.boolean().default(false) }).superRefine(messageFits);

async function requireAuth() {
  const s = await getServerSession(authOptions);
  if (!s?.user) throw new Error('unauthorized');
}

export async function deleteKeyword(id: string) {
  await requireAuth();
  await db.delete(keywords).where(eq(keywords.id, id));
  revalidatePath('/keywords');
}

export async function toggleActive(id: string, active: boolean) {
  await requireAuth();
  await db.update(keywords).set({ isActive: active, updatedAt: new Date() }).where(eq(keywords.id, id));
  revalidatePath('/keywords');
}

/** Abre ou fecha o relatório público. Ao reabrir, o endereço muda. */
export async function shareReport(id: string, open: boolean) {
  await requireAuth();
  await db.update(keywords).set({ reportToken: open === true ? sql`coalesce(${keywords.reportToken}, gen_random_uuid())` : null }).where(eq(keywords.id, id));
  revalidatePath(`/keywords/${id}/results`);
}

export async function resolveMedia(accountId: string, url: string) {
  await requireAuth();
  return findMediaByUrl(accountId, url);
}

export async function createKeyword(data: unknown) {
  await requireAuth();
  const { buttons, ...values } = newRule.parse(data);
  if (await belongsToOther(values.accountId, values.mediaId)) throw new Error('A publicação é de outra conta.');
  await db.transaction(async tx => {
    const [{ id }] = await tx.insert(keywords).values(columns(values)).returning({ id: keywords.id });
    await saveButtons(tx, values.accountId, id, buttons);
  });
  revalidatePath('/keywords');
}

export async function updateKeyword(id: string, data: unknown) {
  await requireAuth();
  const { buttons, wasWaiting, ...values } = savedRule.parse(data);
  const [current] = await db.select({ accountId: keywords.accountId }).from(keywords).where(eq(keywords.id, id));
  if (!current || await belongsToOther(current.accountId, values.mediaId)) throw new Error('A publicação é de outra conta.');
  await db.transaction(async tx => {
    const [saved] = await tx.select({ mediaId: keywords.mediaId }).from(keywords).where(eq(keywords.id, id)).for('update');
    if (wasWaiting && values.mediaId === NEXT_POST) values.mediaId = saved?.mediaId ?? NEXT_POST;
    await tx.update(keywords).set({ ...columns(values), updatedAt: new Date() }).where(eq(keywords.id, id));
    await saveButtons(tx, current.accountId, id, buttons);
  });
  revalidatePath('/keywords');
}
