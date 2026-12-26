import { asc } from 'drizzle-orm';
import { z } from 'zod';
import { accounts, db, type Transaction } from '@/lib/db';
import { matchingInstallation } from '@/lib/test-visitors';
import { instagramLogin } from './login';

const app = z.object({ metaAppId: z.string().regex(/^\d+$/), webhookVerifyToken: z.string().min(32) });

/** App e login que todas as contas dividem. Antes da primeira conta, vêm do ambiente da instalação. */
export async function installation(tx: Transaction | typeof db = db) {
  const [first] = await tx.select().from(accounts).orderBy(asc(accounts.createdAt), asc(accounts.id)).limit(1);
  if (first) {
    const { igLogin, metaAppId, webhookVerifyToken } = first;
    return matchingInstallation(first) ? { igLogin, metaAppId, webhookVerifyToken } : null;
  }
  // A demonstração não tem app, e a homologação recebe a conta no instalador.
  if (process.env.MANOCHAT_MODE !== 'live') return null;
  const env = app.safeParse({ metaAppId: process.env.META_APP_ID, webhookVerifyToken: process.env.IG_WEBHOOK_VERIFY_TOKEN });
  return env.success ? { igLogin: instagramLogin(), ...env.data } : null;
}
