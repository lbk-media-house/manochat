import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export const currentUser = async () => (await getServerSession(authOptions))?.user ?? null;

export async function requireUser() {
  const user = await currentUser();
  if (!user) throw new Error('unauthorized');
  return user;
}

/** Contas, acessos e ajustes de envio ficam com quem administra. */
export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== 'admin') throw new Error('forbidden');
  return user;
}

/** Para páginas. O layout não roda de novo a cada navegação, então cada uma confere. */
export async function adminPage() {
  const user = await currentUser();
  if (user?.role !== 'admin') redirect(user ? '/settings' : '/login');
  return user;
}
