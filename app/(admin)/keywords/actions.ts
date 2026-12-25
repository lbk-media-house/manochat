'use server';
import { db, keywords } from '@/lib/db';
import { dmMessage, replyText, term } from '@/lib/api/keyword-input';
import { intentModes } from '@/lib/intent/types';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { findMediaByUrl } from '@/lib/ig/find-media';

const rule = z.object({
  intentMode: z.enum(intentModes).nullable(),
  primaryTerm: term,
  variations: z.array(term).max(100),
  dmMessage,
  replyText,
  isActive: z.boolean(),
  fuzzyEnabled: z.boolean(),
  mediaId: z.string().max(128).nullable()
}).strict();
const newRule = rule.extend({ accountId: z.string().uuid() });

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

export async function resolveMedia(accountId: string, url: string) {
  await requireAuth();
  return findMediaByUrl(accountId, url);
}

export async function createKeyword(data: unknown) {
  await requireAuth();
  await db.insert(keywords).values(newRule.parse(data));
  revalidatePath('/keywords');
}

export async function updateKeyword(id: string, data: unknown) {
  await requireAuth();
  await db.update(keywords).set({ ...rule.parse(data), updatedAt: new Date() }).where(eq(keywords.id, id));
  revalidatePath('/keywords');
}
