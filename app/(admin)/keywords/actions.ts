'use server';
import { accounts, db, keywords } from '@/lib/db';
import { button, dmMessage, messageFits, replyText, steps, term } from '@/lib/api/keyword-input';
import { MAX_BUTTONS } from '@/lib/dm-text';
import { saveButtons } from '@/lib/links';
import { NEXT_POST } from '@/lib/next-post';
import { intentModes } from '@/lib/intent/types';
import { z } from 'zod';
import { eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { belongsToOther, findMediaByUrl } from '@/lib/ig/find-media';
import { MAX_FILE, readRules, type Problem } from '@/lib/rules-csv';
import { requireUser } from '@/lib/session';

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

export async function deleteKeyword(id: string) {
  await requireUser();
  await db.delete(keywords).where(eq(keywords.id, id));
  revalidatePath('/keywords');
}

export async function toggleActive(id: string, active: boolean) {
  await requireUser();
  await db.update(keywords).set({ isActive: active, updatedAt: new Date() }).where(eq(keywords.id, id));
  revalidatePath('/keywords');
}

/** Abre ou fecha o relatório público. Ao reabrir, o endereço muda. */
export async function shareReport(id: string, open: boolean) {
  await requireUser();
  await db.update(keywords).set({ reportToken: open === true ? sql`coalesce(${keywords.reportToken}, gen_random_uuid())` : null }).where(eq(keywords.id, id));
  revalidatePath(`/keywords/${id}/results`);
}

export async function resolveMedia(accountId: string, url: string) {
  await requireUser();
  return findMediaByUrl(accountId, url);
}

export async function createKeyword(data: unknown) {
  await requireUser();
  const { buttons, ...values } = newRule.parse(data);
  if (await belongsToOther(values.accountId, values.mediaId)) throw new Error('A publicação é de outra conta.');
  await db.transaction(async tx => {
    const [{ id }] = await tx.insert(keywords).values(columns(values)).returning({ id: keywords.id });
    await saveButtons(tx, values.accountId, id, buttons);
  });
  revalidatePath('/keywords');
}

const importFields = z.object({ accountId: z.uuid(), rules: z.string().max(MAX_FILE) });
class ImportRefused extends Error {}

/** Cria todas as regras, pausadas, ou nenhuma. */
export async function importRules(form: FormData): Promise<{ created: number; problems: Problem[] }> {
  await requireUser();
  const { accountId, rules: source } = importFields.parse({ accountId: form.get('accountId'), rules: form.get('rules') });
  if (!await db.$count(accounts, eq(accounts.id, accountId))) throw new Error('Conta não encontrada.');
  const { rules, problems } = readRules(source);
  const ready: { row: number; buttons: z.infer<typeof button>[]; values: typeof keywords.$inferInsert }[] = [];
  for (const { row, rule: { postUrl, buttons = [], primaryTerm, variations, dmMessage, replyText, isActive, fuzzyEnabled } } of rules) {
    const media = postUrl ? await findMediaByUrl(accountId, postUrl) : null;
    if (postUrl && !media) problems.push({ row, text: 'não achei essa publicação na conta. Confira o link ou aguarde a sincronização' });
    ready.push({ row, buttons, values: { accountId, primaryTerm, variations, dmMessage, replyText, isActive, fuzzyEnabled, mediaId: media?.id ?? null } });
  }
  // Duas importações das mesmas palavras em ordens diferentes travariam uma à outra no banco.
  const order = ({ values }: (typeof ready)[number]) => values.primaryTerm + '\n' + (values.mediaId ?? '');
  ready.sort((a, b) => order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : a.row - b.row);
  if (!problems.length) await db.transaction(async tx => {
    for (const { row, buttons, values } of ready) {
      const [created] = await tx.insert(keywords).values(values).onConflictDoNothing().returning({ id: keywords.id });
      if (created) await saveButtons(tx, accountId, created.id, buttons);
      else problems.push({ row, text: `já existe uma regra para "${values.primaryTerm}" ${values.mediaId ? 'nessa publicação' : 'em todos os posts'}` });
    }
    if (problems.length) throw new ImportRefused();
  }).catch(error => { if (!(error instanceof ImportRefused)) throw error; });
  if (problems.length) return { created: 0, problems: problems.sort((a, b) => a.row - b.row) };
  revalidatePath('/keywords');
  return { created: ready.length, problems };
}

export async function updateKeyword(id: string, data: unknown) {
  await requireUser();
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
