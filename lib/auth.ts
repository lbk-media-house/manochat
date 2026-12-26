import { randomBytes } from 'node:crypto';
import type { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db, users } from '@/lib/db';
import { isLockedOut, recordAttempt, extractIp } from '@/lib/auth-attempts';
import { decrypt } from '@/lib/crypto';
import { verifyTotp, consumeBackupCode } from '@/lib/totp';
import { logger } from '@/lib/logger';
import { tokenUser } from '@/lib/token-user';

// Hash de um valor aleatório descartado, com o mesmo custo das senhas.
const noUserHash = bcrypt.hash(randomBytes(32).toString('hex'), 12);

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { type: 'email' },
        password: { type: 'password' },
        totp: { type: 'text' }
      },
      async authorize(creds, req) {
        if (!creds?.email || !creds?.password) return null;
        const email = creds.email.trim().toLowerCase();
        const ip = extractIp(req?.headers as Record<string, string | string[] | undefined> | undefined);

        if (await isLockedOut(email)) {
          logger.warn({ email, ip }, 'login locked out');
          await recordAttempt(email, ip, false);
          return null;
        }

        const [u] = await db.select().from(users).where(eq(users.email, email)).limit(1);
        // Compara mesmo sem cadastro. O tempo da resposta não pode dizer se o e-mail existe.
        const passwordOk = await bcrypt.compare(creds.password, u?.passwordHash ?? await noUserHash) && !!u;
        if (!passwordOk) {
          await recordAttempt(email, ip, false);
          logger.warn({ email, ip }, 'login failed: bad password');
          return null;
        }

        if (u.totpEnabled) {
          const code = (creds.totp ?? '').trim();
          if (!code) {
            await recordAttempt(email, ip, false);
            logger.warn({ email, ip }, 'login failed: totp required');
            return null;
          }
          let totpOk = false;
          if (/^\d{6}$/.test(code) && u.totpSecret) {
            totpOk = verifyTotp(decrypt(u.totpSecret), code);
          } else if (u.totpBackupCodes && u.totpBackupCodes.length > 0) {
            const result = await consumeBackupCode(code, u.totpBackupCodes);
            if (result.ok) {
              await db.update(users).set({ totpBackupCodes: result.remaining }).where(eq(users.id, u.id));
              totpOk = true;
              logger.warn({ email, ip, remaining: result.remaining.length }, 'login: backup code used');
            }
          }
          if (!totpOk) {
            await recordAttempt(email, ip, false);
            logger.warn({ email, ip }, 'login failed: bad totp');
            return null;
          }
        }

        await recordAttempt(email, ip, true);
        return { id: u.id, email: u.email, name: u.name ?? null };
      }
    })
  ],
  callbacks: {
    // Sem o banco, o acesso é negado, mas um erro aqui faria o NextAuth apagar o cookie de todo mundo.
    session: async ({ session, token }) => ({ expires: session.expires, user: await tokenUser(token).catch(() => null) ?? undefined })
  },
  session: { strategy: 'jwt', maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: '/login' }
};
