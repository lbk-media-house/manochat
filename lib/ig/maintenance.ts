import { accounts, db, igMedia } from '@/lib/db';
import { decrypt } from '@/lib/crypto';
import { sql } from 'drizzle-orm';
import { graphRequest, identify } from './connection';
import { parseMediaPage } from './media-sync';

export async function validateAccount() {
  const rows = await db.select().from(accounts).limit(2);
  const account = rows[0];
  if (rows.length !== 1 || !account.isActive || account.igUserId === 'demo') throw new Error('Conta indisponível');
  const token = decrypt(account.igAccessToken);
  await identify(token, account.igUserId);
  await db.execute(sql`insert into ops_heartbeat (name, at) values ('instagram', now())
    on conflict (name) do update set at = now()`);
  return {account, token};
}

export async function syncMedia() {
  if (process.env.MANOCHAT_MODE !== 'live') throw new Error('Sincronização exige modo conectado.');
  const {account, token} = await validateAccount();
  let url: string | null = 'me/media?limit=50&fields=id,permalink,media_type,caption,timestamp';
  for (let page = 0; url && page < 60; page++) {
    const body = await graphRequest(url, token);
    if (!Array.isArray((body as { data?: unknown })?.data)) throw new Error('Página de mídia inválida');
    const media = parseMediaPage(body);
    for (const item of media.items) {
      const {id, ...fields} = item;
      await db.insert(igMedia).values({id, accountId:account.id, ...fields})
        .onConflictDoUpdate({target:igMedia.id, set:{...fields, syncedAt:new Date()}});
    }
    url = media.nextUrl;
  }
}
