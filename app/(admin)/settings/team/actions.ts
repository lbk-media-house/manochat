'use server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db, invites, roles, type Role } from '@/lib/db';
import { panelUrl } from '@/lib/ig/oauth';
import { logger } from '@/lib/logger';
import { requireAdmin } from '@/lib/session';
import { changeMember, createInvite } from '@/lib/team';

const fields = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()), role: z.enum(roles) });

export async function invite(form: FormData) {
  const { id } = await requireAdmin();
  const { email, role } = fields.parse(Object.fromEntries(form));
  const code = await createInvite(email, role, id);
  if (code) logger.info({ userId: id, role }, 'Convite criado');
  revalidatePath('/settings/team');
  return { email, link: code && panelUrl('/invite/' + code).href };
}

export async function cancelInvite(id: string) {
  const { id: userId } = await requireAdmin();
  await db.delete(invites).where(eq(invites.id, z.uuid().parse(id)));
  logger.info({ userId, invite: id }, 'Convite cancelado');
  revalidatePath('/settings/team');
}

export async function updateMember(id: string, role: Role | null) {
  const { id: actor } = await requireAdmin();
  // O banco lê maiúsculas e minúsculas como o mesmo ID. A comparação com quem age precisa da mesma forma.
  const member = z.uuid().toLowerCase().parse(id), next = z.enum(roles).nullable().parse(role);
  if (await changeMember(actor, member, next)) logger.info({ userId: actor, member, role: next }, 'Acesso alterado pelo painel');
  revalidatePath('/settings/team');
}
