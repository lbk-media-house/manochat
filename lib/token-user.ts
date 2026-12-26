import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, users } from '@/lib/db';

/** A pessoa do login, se ainda tem acesso. O cookie vale 30 dias, então remover alguém só tem efeito com esta consulta. */
export async function tokenUser(token: { sub?: string } | null) {
  if (!z.uuid().safeParse(token?.sub).success) return null;
  const [user] = await db.select({ id: users.id, email: users.email, name: users.name, role: users.role }).from(users).where(eq(users.id, token!.sub!));
  return user ?? null;
}
