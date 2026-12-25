import { NextRequest, NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db, accounts } from '@/lib/db';
import { logger } from '@/lib/logger';
import { bearerMatches } from '@/lib/api/bearer';
import { keywordInput } from '@/lib/api/keyword-input';
import { dmFits } from '@/lib/dm-text';
import { activeButtons, saveButtons } from '@/lib/links';
import { rateLimit } from '@/lib/api/rate-limit';
import { extractIp } from '@/lib/auth-attempts';
import { belongsToOther, findMediaByUrl } from '@/lib/ig/find-media';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 8 * 1024;
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

class MessageTooLong extends Error {}

const json = (status: number, body: unknown) => NextResponse.json(body, { status });

export async function POST(req: NextRequest) {
  const expected = process.env.MANOCHAT_API_TOKEN;
  if (!expected) {
    logger.error('MANOCHAT_API_TOKEN not set');
    return json(503, { error: 'api_disabled' });
  }

  const ip = extractIp(Object.fromEntries(req.headers)) ?? 'unknown';
  if (!rateLimit(ip, RATE_LIMIT, RATE_WINDOW_MS)) {
    logger.warn({ ip }, 'api keywords: rate limited');
    return json(429, { error: 'rate_limited' });
  }

  if (!bearerMatches(req.headers.get('authorization'), expected)) {
    logger.warn({ ip }, 'api keywords: unauthorized');
    return json(401, { error: 'unauthorized' });
  }

  const reader = req.body?.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (let r = await reader?.read(); r && !r.done; r = await reader!.read()) {
    if ((total += r.value.byteLength) > MAX_BODY_BYTES) {
      await reader!.cancel();
      return json(413, { error: 'payload_too_large' });
    }
    chunks.push(r.value);
  }
  const raw = Buffer.concat(chunks).toString('utf8');

  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json(400, { error: 'invalid_json' }); }
  const parsed = keywordInput.safeParse(body);
  if (!parsed.success) return json(400, { error: 'invalid_body', issues: parsed.error.issues });
  const d = parsed.data;

  const all = await db.select({ id: accounts.id, igUserId: accounts.igUserId, igUsername: accounts.igUsername }).from(accounts);
  if (!all.length) {
    logger.error('api keywords: no account');
    return json(500, { error: 'no_account' });
  }
  const candidates = d.account
    ? all.filter(a => a.igUserId === d.account || a.igUsername.toLowerCase() === d.account)
    : all;
  // Na dúvida entre duas contas, nunca escolha por quem chamou.
  if (candidates.length !== 1) return json(400, { error: d.account ? 'account_not_found' : 'account_required' });
  const [acc] = candidates;

  let mediaId = d.mediaId;
  if (d.postUrl) {
    const media = await findMediaByUrl(acc.id, d.postUrl);
    if (!media) return json(400, { error: 'post_not_found' });
    mediaId = media.id;
  } else if (await belongsToOther(acc.id, mediaId)) return json(400, { error: 'post_not_found' });

  const inserir = sql`
    insert into keywords (account_id, primary_term, variations, media_id, dm_message, reply_text, is_active, fuzzy_enabled)
    values (${acc.id}, ${d.primaryTerm}, ${sql.param(d.variations)}::text[], ${mediaId}, ${d.dmMessage}, ${d.replyText}, ${d.isActive}, ${d.fuzzyEnabled})`;
  type Resultado = { id: string; primary_term: string; created: boolean };

  const row = await db.transaction(async tx => {
    if (d.seExistir === 'recusar') {
      const [criada] = await tx.execute<Resultado>(sql`
        ${inserir}
        on conflict (account_id, primary_term, coalesce(media_id, '')) do nothing
        returning id, primary_term, true as created`);
      if (criada) {
        await saveButtons(tx, acc.id, criada.id, d.buttons ?? []);
        return criada;
      }

      const [igual] = await tx.execute<Resultado>(sql`
        select id, primary_term, false as created from keywords
        where account_id = ${acc.id} and primary_term = ${d.primaryTerm}
          and coalesce(media_id, '') = coalesce(${mediaId}::text, '')
          and variations = ${sql.param(d.variations)}::text[]
          and dm_message = ${d.dmMessage}
          and reply_text is not distinct from ${d.replyText}::text
          and is_active = ${d.isActive} and fuzzy_enabled = ${d.fuzzyEnabled}
        for share`);
      if (!igual || !d.buttons) return igual;
      const atuais = await activeButtons(tx, igual.id);
      const iguais = atuais.length === d.buttons.length && atuais.every((b, i) => b.title === d.buttons![i].title && b.url === d.buttons![i].url);
      return iguais ? igual : undefined;
    }

    const [salva] = await tx.execute<Resultado>(sql`
      ${inserir}
      on conflict (account_id, primary_term, coalesce(media_id, '')) do update set
        dm_message = excluded.dm_message, variations = excluded.variations, reply_text = excluded.reply_text,
        is_active = excluded.is_active, updated_at = now()
      returning id, primary_term, (xmax = 0) as created`);
    if (d.buttons) await saveButtons(tx, acc.id, salva.id, d.buttons);
    // Quem não informa botões mantém os do painel. O texto novo precisa caber junto deles.
    else if (!dmFits(d.dmMessage, true) && (await activeButtons(tx, salva.id)).length) throw new MessageTooLong();
    return salva;
  }, { isolationLevel: 'read committed' }).catch(error => {
    if (error instanceof MessageTooLong) return 'message_too_long' as const;
    throw error;
  });
  if (row === 'message_too_long') return json(400, { error: row });
  if (!row) return json(409, { erro: 'palavra_em_uso' });

  logger.info({ ip, accountId: acc.id, id: row.id, primaryTerm: row.primary_term, mediaId, created: row.created }, 'api keywords: saved');
  return json(row.created ? 201 : 200, { id: row.id, primaryTerm: row.primary_term, created: row.created });
}
