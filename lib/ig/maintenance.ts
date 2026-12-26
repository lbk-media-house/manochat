import { accounts, db, igMedia, type Account } from '@/lib/db';
import { connectedMode, matchingInstallation } from '@/lib/test-visitors';
import { decrypt, encrypt } from '@/lib/crypto';
import { and, asc, eq } from 'drizzle-orm';
import { logger } from '@/lib/logger';
import { graphRequest, identify, refreshAccessToken, subscribeAccount, tokenRefreshEnabled } from './connection';
import { accountNode } from './login';
import { parseMediaPage } from './media-sync';
import { readMetrics } from './metrics';

async function activeAccounts() {
  const rows = await db.select().from(accounts).where(eq(accounts.isActive, true)).orderBy(asc(accounts.createdAt), asc(accounts.id));
  return rows.filter(account => matchingInstallation(account) && /^\d+$/.test(account.igUserId));
}

// A falha de uma conta não impede as outras. O primeiro erro sobe depois que todas foram atendidas.
async function eachAccount<T>(rows: Account[], run: (account: Account) => Promise<T>) {
  const results: T[] = [];
  const failures: unknown[] = [];
  for (const { id } of rows) {
    try {
      // Atender as anteriores pode demorar. Quem foi desconectado nesse tempo fica de fora.
      const [account] = await db.select().from(accounts).where(and(eq(accounts.id, id), eq(accounts.isActive, true)));
      if (account) results.push(await run(account));
    } catch (error) {
      failures.push(error);
      logger.warn({ accountId: id }, 'Falha na manutenção de uma conta');
    }
  }
  if (failures.length) throw failures[0];
  return results;
}

export async function eachConnected<T>(run: (account: Account, token: string) => Promise<T>, only?: string[]) {
  const rows = (await activeAccounts()).filter(account => !only || only.includes(account.id));
  if (!rows.length) throw new Error('Conta indisponível');
  const results = await eachAccount(rows, async account => {
    const token = await validate(account);
    return token ? [await run(account, token)] : [];
  });
  return results.flat() as T[];
}

const DAY_MS = 86400000;

export async function renewTokenIfDue() {
  if (!tokenRefreshEnabled()) return false;
  return (await eachAccount(await activeAccounts(), renew)).includes(true);
}

async function renew(account: Account) {
  const now = Date.now();
  if (now - account.updatedAt.getTime() < DAY_MS) return false;
  if (account.tokenExpiresAt) {
    const remaining = account.tokenExpiresAt.getTime() - now;
    if (remaining <= 0 || remaining > 10 * DAY_MS) return false;
  }

  const unchanged = and(
    eq(accounts.id, account.id), eq(accounts.isActive, true),
    eq(accounts.igUserId, account.igUserId), eq(accounts.igAccessToken, account.igAccessToken)
  );
  const previous = decrypt(account.igAccessToken);
  await identify(previous, account.igUserId);
  // O operador pode ter desconectado a conta enquanto a Meta verificava a identidade.
  if (!await db.$count(accounts, unchanged)) return false;
  const next = await refreshAccessToken(previous);
  const expires = new Date(Date.now() + next.expires_in * 1000);
  const owner = await identify(next.access_token, account.igUserId);

  // A desconexão ou troca manual durante as chamadas à Meta tem precedência.
  const saved = await db.update(accounts).set({
    igAccessToken: encrypt(next.access_token), igUsername: owner.username,
    tokenExpiresAt: expires, validatedAt: new Date(), updatedAt: new Date()
  }).where(unchanged).returning({ id: accounts.id });
  return saved.length === 1;
}

// ponytail: cada conta relê a lista do seu token. Guarde a lista por token no ciclo se dezenas de contas dividirem um só.
async function validate(account: Account) {
  const token = decrypt(account.igAccessToken);
  // O nome escolhe a conta na API e no painel, então acompanha as mudanças feitas no Instagram.
  const { username } = await identify(token, account.igUserId);
  const saved = await db.update(accounts).set({ validatedAt: new Date(), igUsername: username })
    .where(and(eq(accounts.id, account.id), eq(accounts.igAccessToken, account.igAccessToken))).returning({ id: accounts.id });
  return saved.length ? token : null;
}

export async function validateAccounts() {
  await eachConnected(async () => undefined);
}

export async function subscribeAccounts(comments?: boolean) {
  await eachConnected((account, token) => subscribeAccount(account.igUserId, token, comments));
}

export async function syncMedia(accountId?: string) {
  if (!connectedMode()) throw new Error('Sincronização exige modo conectado.');
  await eachConnected(async (account, token) => {
    await syncAccountMedia(account, token);
    if (process.env.MANOCHAT_MODE === 'live') await readMetrics(account, token);
  }, accountId ? [accountId] : undefined);
}

export async function syncAccountMedia(account: Account, token: string, pages = 60) {
  let url: string | null = accountNode(account.igUserId) + '/media?limit=50&fields=id,permalink,media_type,caption,timestamp,like_count,comments_count';
  for (let page = 0; url && page < pages; page++) {
    const body = await graphRequest(url, token);
    if (!Array.isArray((body as { data?: unknown })?.data)) throw new Error('Página de mídia inválida');
    const media = parseMediaPage(body);
    for (const item of media.items) {
      const {id, ...fields} = item;
      await db.insert(igMedia).values({id, accountId:account.id, ...fields})
        .onConflictDoUpdate({target:[igMedia.accountId, igMedia.id], set:{...fields, syncedAt:new Date()}});
    }
    url = media.nextUrl;
  }
}
