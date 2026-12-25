import { accounts, db, igMedia } from '@/lib/db';
import { connectedMode, matchingInstallation } from '@/lib/test-visitors';
import { decrypt, encrypt } from '@/lib/crypto';
import { and, eq, sql } from 'drizzle-orm';
import { graphRequest, identify, refreshAccessToken, tokenRefreshEnabled } from './connection';
import { accountNode } from './login';
import { parseMediaPage } from './media-sync';

async function activeAccount() {
  const rows = await db.select().from(accounts).limit(2);
  const account = rows[0];
  return rows.length === 1 && matchingInstallation(account) && account.isActive && /^\d+$/.test(account.igUserId) ? account : null;
}

const DAY_MS = 86400000;

export async function renewTokenIfDue() {
  if (!tokenRefreshEnabled()) return false;
  const account = await activeAccount();
  const now = Date.now();
  if (!account || now - account.updatedAt.getTime() < DAY_MS) return false;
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
    tokenExpiresAt: expires, updatedAt: new Date()
  }).where(unchanged).returning({ id: accounts.id });
  return saved.length === 1;
}

export async function validateAccount() {
  const account = await activeAccount();
  if (!account) throw new Error('Conta indisponível');
  const token = decrypt(account.igAccessToken);
  await identify(token, account.igUserId);
  await db.execute(sql`insert into ops_heartbeat (name, at) values ('instagram', now())
    on conflict (name) do update set at = now()`);
  return {account, token};
}

export async function syncMedia() {
  if (!connectedMode()) throw new Error('Sincronização exige modo conectado.');
  const {account, token} = await validateAccount();
  let url: string | null = accountNode(account.igUserId) + '/media?limit=50&fields=id,permalink,media_type,caption,timestamp';
  for (let page = 0; url && page < 60; page++) {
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
