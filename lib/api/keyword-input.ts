import { z } from 'zod';
import { dmFits, MAX_BUTTONS, MAX_TITLE, personalize } from '@/lib/dm-text';
import { MAX_SECOND_DELAY } from '@/lib/step-limits';

export const term = z.string().trim().min(1).max(200);
// Sem interromper no limite, o zod ainda passaria o texto inteiro para a conferência seguinte.
export const dmMessage = z.string().trim().min(1).max(4000, { abort: true }).refine(text => personalize(text, null).trim() !== '', { message: 'inclua um texto além do nome' });
export function messageFits(rule: { dmMessage: string; buttons?: unknown[] }, ctx: z.RefinementCtx) {
  if (!dmFits(rule.dmMessage, Boolean(rule.buttons?.length))) ctx.addIssue({ code: 'custom', message: 'a mensagem passa do limite da Meta', path: ['dmMessage'] });
}
const ask = z.object({
  message: dmMessage.refine(text => dmFits(text, true), { message: 'a mensagem passa do limite da Meta' }),
  button: z.string().trim().min(1).max(MAX_TITLE)
}).strict().nullable().default(null);
export const steps = {
  opening: ask,
  follow: ask,
  second: z.object({
    message: dmMessage.refine(text => dmFits(text, false), { message: 'a mensagem passa do limite da Meta' }),
    delayMin: z.number().int().min(0).max(MAX_SECOND_DELAY)
  }).strict().nullable().default(null)
};
export const button = z.object({
  title: z.string().trim().min(1).max(MAX_TITLE),
  url: z.string().trim().max(2000).transform((value, ctx) => {
    const url = URL.canParse(value) ? new URL(value) : null;
    if (url && /^https?:$/.test(url.protocol) && !url.username && !url.password && url.href.length <= 2000) return url.href;
    ctx.addIssue({ code: 'custom', message: 'use um endereço http ou https de até 2.000 caracteres' });
    return z.NEVER;
  })
}).strict();
export const replyText = z.string().trim().max(2000).nullable();

export const keywordInput = z.object({
  seExistir: z.literal('recusar').optional(),
  account: z.string().trim().min(1).max(64).transform(s => s.replace(/^@/, '').toLowerCase()).pipe(z.string().min(1)).optional(),
  primaryTerm: term.transform(s => s.toLowerCase()),
  variations: z.array(z.string().max(200)).max(50).default([])
    .transform(vs => Array.from(new Set(vs.map(v => v.trim().toLowerCase()).filter(Boolean)))),
  dmMessage,
  buttons: z.array(button).max(MAX_BUTTONS).optional(),
  replyText: replyText.default(null).transform(s => s || null),
  mediaId: z.string().trim().min(1).max(64).nullable().default(null),
  postUrl: z.string().trim().url().max(500).nullable().default(null),
  isActive: z.boolean().default(true),
  fuzzyEnabled: z.boolean().default(true)
}).strict().refine(d => !(d.mediaId && d.postUrl), { message: 'informe mediaId ou postUrl, não os dois' }).superRefine(messageFits);

export type KeywordInput = z.infer<typeof keywordInput>;
