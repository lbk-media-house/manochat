'use server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { createReadKey } from '@/lib/api/read-keys';
import { authOptions } from '@/lib/auth';
import { db, readKeys } from '@/lib/db';

const fields = z.object({ name: z.string().trim().min(1).max(60), days: z.coerce.number().pipe(z.union([z.literal(30), z.literal(90), z.literal(365)])) });

async function requireAuth() {
  if (!(await getServerSession(authOptions))?.user) throw new Error('unauthorized');
}

export async function createKey(form: FormData) {
  await requireAuth();
  const { name, days } = fields.parse(Object.fromEntries(form));
  const key = await createReadKey(name, days);
  revalidatePath('/settings/keys');
  return { name, key };
}

export async function revokeKey(id: string) {
  await requireAuth();
  await db.delete(readKeys).where(eq(readKeys.id, z.uuid().parse(id)));
  revalidatePath('/settings/keys');
}
