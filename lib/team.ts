import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { and, eq, gt, sql, type AnyColumn } from 'drizzle-orm';
import { z } from 'zod';
import { db, invites, readKeys, users, type Role } from '@/lib/db';

const INVITE_DAYS = 7;
const hashOf = (code: string) => createHash('sha256').update(code).digest('hex');
/** Quem criou ainda administra o painel. Conferir no uso cobre também o que foi criado durante a remoção. */
export const byAdmin = (creator: AnyColumn) => sql`exists (select 1 from users creator where creator.id = ${creator} and creator.role = 'admin')`;
const valid = (code: string) => and(eq(invites.hash, hashOf(code)), gt(invites.expiresAt, sql`now()`), byAdmin(invites.createdBy));

/** Código do convite, ou null se a pessoa já tem acesso. Outro convite para o mesmo e-mail invalida o anterior. */
export async function createInvite(email: string, role: Role, createdBy: string) {
  if (await db.$count(users, eq(users.email, email))) return null;
  const code = randomBytes(32).toString('base64url');
  const values = { role, createdBy, hash: hashOf(code), createdAt: sql`now()`, expiresAt: sql`now() + make_interval(days => ${INVITE_DAYS})` };
  await db.insert(invites).values({ email, ...values }).onConflictDoUpdate({ target: invites.email, set: values });
  return code;
}

export async function findInvite(code: string) {
  const [invite] = await db.select({ email: invites.email, role: invites.role }).from(invites).where(valid(code));
  return invite ?? null;
}

// O bcrypt ignora o que passa de 72 bytes.
export const newPassword = z.string().min(14).refine(value => Buffer.byteLength(value) <= 72);

/** O convite vale uma vez. O e-mail e o papel saem dele, nunca do formulário. */
export async function acceptInvite(code: string, name: string, password: string) {
  if (!await findInvite(code)) return false;
  const passwordHash = await bcrypt.hash(password, 12);
  return db.transaction(async tx => {
    const [invite] = await tx.delete(invites).where(valid(code)).returning();
    if (!invite) return false;
    const added = await tx.insert(users).values({ email: invite.email, role: invite.role, name, passwordHash }).onConflictDoNothing().returning({ id: users.id });
    return added.length === 1;
  });
}

/** Muda o papel de outra pessoa, ou tira o acesso dela com null. Ninguém altera o próprio acesso, então sempre sobra quem administre. */
export async function changeMember(actorId: string, memberId: string, role: Role | null) {
  if (actorId === memberId) return false;
  return db.transaction(async tx => {
    // Duas pessoas podem se remover ao mesmo tempo. A segunda espera aqui e descobre que perdeu o papel.
    const admins = await tx.select({ id: users.id }).from(users).where(eq(users.role, 'admin')).orderBy(users.id).for('update');
    if (!admins.some(admin => admin.id === actorId)) return false;
    const member = eq(users.id, memberId);
    const [changed] = role ? await tx.update(users).set({ role }).where(member).returning() : await tx.delete(users).where(member).returning();
    // Um convite ou uma chave guardados devolveriam o acesso retirado. O convite pode ser dela ou para ela.
    if (!role && changed) await tx.delete(invites).where(eq(invites.email, changed.email));
    if (role !== 'admin') for (const table of [invites, readKeys]) await tx.delete(table).where(eq(table.createdBy, memberId));
    return changed !== undefined;
  });
}
