import type { DefaultSession } from 'next-auth';
import type { Role } from '@/lib/db';

declare module 'next-auth' {
  interface Session extends Omit<DefaultSession, 'user'> { user?: { id: string; email: string; name: string | null; role: Role } }
}
