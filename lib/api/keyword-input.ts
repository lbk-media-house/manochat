import { z } from 'zod';

const term = z.string().trim().min(1).max(200);

export const keywordInput = z.object({
  seExistir: z.literal('recusar').optional(),
  primaryTerm: term.transform(s => s.toLowerCase()),
  variations: z.array(z.string().max(200)).max(50).default([])
    .transform(vs => Array.from(new Set(vs.map(v => v.trim().toLowerCase()).filter(Boolean)))),
  dmMessage: z.string().trim().min(1).max(4000),
  replyText: z.string().trim().max(2000).nullable().default(null).transform(s => s || null),
  mediaId: z.string().trim().min(1).max(64).nullable().default(null),
  postUrl: z.string().trim().url().max(500).nullable().default(null),
  isActive: z.boolean().default(true),
  fuzzyEnabled: z.boolean().default(true)
}).strict().refine(d => !(d.mediaId && d.postUrl), { message: 'informe mediaId ou postUrl, não os dois' });

export type KeywordInput = z.infer<typeof keywordInput>;
