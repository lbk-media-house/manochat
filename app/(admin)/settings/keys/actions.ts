'use server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createReadKey } from '@/lib/api/read-keys';
import { db, readKeys } from '@/lib/db';
import { requireAdmin } from '@/lib/session';

const fields = z.object({ name: z.string().trim().min(1).max(60), days: z.coerce.number().pipe(z.union([z.literal(30), z.literal(90), z.literal(365)])) });

export async function createKey(form: FormData) {
  const { id } = await requireAdmin();
  const { name, days } = fields.parse(Object.fromEntries(form));
  const key = await createReadKey(name, days, id);
  revalidatePath('/settings/keys');
  return { name, key };
}

export async function revokeKey(id: string) {
  await requireAdmin();
  await db.delete(readKeys).where(eq(readKeys.id, z.uuid().parse(id)));
  revalidatePath('/settings/keys');
}
