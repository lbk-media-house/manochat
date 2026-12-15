'use server';
import { db, keywords, accounts } from '@/lib/db';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { findMediaByUrl } from '@/lib/ig/find-media';

const rule = z.object({primaryTerm:z.string().trim().min(1).max(120),
  variations:z.array(z.string().min(1).max(120)).max(100), dmMessage:z.string().trim().min(1).max(1000),
  replyText:z.string().max(1000).nullable(), isActive:z.boolean(), fuzzyEnabled:z.boolean(), mediaId:z.string().max(128).nullable()}).strict();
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

export async function resolveMedia(url: string) {
  await requireAuth();
  return findMediaByUrl(url);
}

export async function createKeyword(data: { primaryTerm: string; variations: string[]; dmMessage: string; replyText: string | null; isActive: boolean; fuzzyEnabled: boolean; mediaId: string | null }) {
  await requireAuth();
  const [acc] = await db.select().from(accounts).limit(1);
  if (!acc) throw new Error('no account');
  await db.insert(keywords).values({ accountId: acc.id, ...rule.parse(data) });
  revalidatePath('/keywords');
}

export async function updateKeyword(id: string, data: { primaryTerm: string; variations: string[]; dmMessage: string; replyText: string | null; isActive: boolean; fuzzyEnabled: boolean; mediaId: string | null }) {
  await requireAuth();
  await db.update(keywords).set({ ...rule.parse(data), updatedAt: new Date() }).where(eq(keywords.id, id));
  revalidatePath('/keywords');
}
