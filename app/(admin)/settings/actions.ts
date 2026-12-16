'use server';
import { db, settings, accounts } from '@/lib/db';
import { intentModes } from '@/lib/intent/types';
import { reviewLines, validReviewPhrases } from '@/lib/intent/phrases';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { identify } from '@/lib/ig/connection';
import { encrypt } from '@/lib/crypto';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

async function requireAuth() {
  const s = await getServerSession(authOptions);
  if (!s?.user) throw new Error('unauthorized');
}

const preferences = z.object({
  globalUserCooldownH: z.number().int().min(0).max(720).nullable(),
  defaultReplyText: z.string().max(1000).nullable(),
  conversationWindowH: z.number().int().min(1).max(168),
  intentMode: z.enum(intentModes),
  reviewPhrases: z.string().max(6100).refine(validReviewPhrases).transform(reviewLines)
}).strict();

export async function updateSettings(accountId: string, data: unknown) {
  await requireAuth();
  const parsed = preferences.parse(data);
  const values = { ...parsed, intentGuardEnabled: parsed.intentMode !== 'any', updatedAt: new Date() };
  await db.insert(settings).values({ accountId, ...values })
    .onConflictDoUpdate({ target: settings.accountId, set: values });
  revalidatePath('/settings');
}

export async function rotateToken(accountId: string, newToken: string) {
  await requireAuth();
  if (process.env.MANOCHAT_MODE !== 'live') throw new Error('Apenas para uma conta conectada');
  const [acc] = await db.select().from(accounts).where(eq(accounts.id, accountId));
  if (!acc) throw new Error('Conta indisponível');
  const owner = await identify(newToken, acc.igUserId);
  await db.update(accounts).set({
    igAccessToken: encrypt(newToken.trim()), igUsername:owner.username, isActive:true,
    tokenExpiresAt: null,
    updatedAt: new Date()
  }).where(eq(accounts.id, accountId));
  revalidatePath('/settings');
}

export async function revokeToken(accountId: string) {
  await requireAuth();
  if (process.env.MANOCHAT_MODE !== 'live') throw new Error('Modo de demonstração');
  await db.update(accounts).set({
    igAccessToken: encrypt('REVOKED'),
    tokenExpiresAt: new Date(0),
    isActive: false,
    updatedAt: new Date()
  }).where(eq(accounts.id, accountId));
  revalidatePath('/settings');
}
