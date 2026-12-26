import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accounts, db, events, igMedia, keywords, type Account } from '@/lib/db';
import { NEXT_POST } from '@/lib/next-post';
import { GraphError, graphRequest, RefreshConfigError } from './connection';
import { eachConnected, syncAccountMedia } from './maintenance';

const MINUTE = 60_000;
const WINDOW = 24 * 60 * MINUTE;
// O aviso da Meta tem prioridade. A busca só considera o que já deveria ter chegado.
const GRACE = 5 * MINUTE;
const RECENT_POSTS = 10;
const MAX_POSTS = 25;
const MAX_PAGES = 10;
const MAX_NEW = 50;
const RATE_LIMITS = [4, 17, 32, 613, 80002];

/** Desligada sem valor. Quem desativou os comentários na Meta não pode passar a respondê-los com uma atualização. */
export function recoveryEnabled() {
  const mode = process.env.MANOCHAT_RECOVER_COMMENTS || 'off';
  if (mode !== 'on' && mode !== 'off') throw new RefreshConfigError('MANOCHAT_RECOVER_COMMENTS deve ser on ou off.');
  return mode === 'on' && process.env.MANOCHAT_MODE === 'live';
}

// O PostgreSQL recusa o caractere nulo e, com ele, o lote inteiro.
const clean = (max: number) => z.string().max(max).transform(value => value.replaceAll('\0', ''));

const author = z.object({ id: z.string().min(1).max(64), username: clean(64).optional() });
const comment = z.object({
  id: z.string().min(1).max(128), text: clean(10_000).optional(), hidden: z.boolean().optional(), from: author,
  timestamp: z.string().transform(value => new Date(value)).refine(value => !Number.isNaN(value.getTime())),
  replies: z.object({ data: z.array(z.object({ from: author.partial().optional() })), paging: z.object({ next: z.string().optional() }).optional() }).optional()
});
const page = z.object({ data: z.array(z.unknown()), paging: z.object({ next: z.string().optional() }).optional() });
type Comment = z.infer<typeof comment>;

async function readComments(mediaId: string, token: string, since: number) {
  const found: Comment[] = [];
  let next: string | undefined = mediaId + '/comments?limit=50&fields=id,text,timestamp,hidden,from,replies{from}';
  for (let count = 0; next && count < MAX_PAGES; count++) {
    const body: z.infer<typeof page> = page.parse(await graphRequest(next, token));
    const valid = body.data.flatMap(item => comment.safeParse(item).data ?? []);
    found.push(...valid);
    // A Meta devolve os mais novos primeiro.
    if (valid.some(item => item.timestamp.getTime() < since)) break;
    next = body.paging?.next;
  }
  return found;
}

/** Publicações com regra ativa. Uma regra geral vale para as mais recentes. */
async function watchedPosts(account: Account, token: string) {
  // O ID da regra pode vir do painel ou da API. Só vale o que foi lido da própria conta, porque um token pode alcançar outras.
  const rules = await db.select({ mediaId: keywords.mediaId, own: igMedia.id }).from(keywords)
    .leftJoin(igMedia, and(eq(igMedia.accountId, keywords.accountId), eq(igMedia.id, keywords.mediaId)))
    .where(and(eq(keywords.accountId, account.id), eq(keywords.isActive, true))).orderBy(desc(keywords.updatedAt));
  const posts = new Set(rules.flatMap(rule => rule.own ?? []));
  if (rules.some(rule => rule.mediaId === null)) {
    await syncAccountMedia(account, token, 1);
    const recent = await db.select({ id: igMedia.id }).from(igMedia).where(eq(igMedia.accountId, account.id))
      .orderBy(sql`${igMedia.postedAt} desc nulls last`).limit(RECENT_POSTS);
    // As recentes vão primeiro, onde se concentram os comentários.
    return [...new Set([...recent.map(post => post.id), ...posts])].slice(0, MAX_POSTS);
  }
  return [...posts].slice(0, MAX_POSTS);
}

async function recover(account: Account, token: string) {
  // Enquanto a conta esteve desconectada, nenhuma resposta era esperada.
  const since = Math.max(Date.now() - WINDOW, account.updatedAt.getTime());
  const ours = (from?: { id?: string; username?: string }) =>
    from?.id === account.igUserId || from?.username?.toLowerCase() === account.igUsername.toLowerCase();
  // Com mais respostas do que a página mostra, a da conta pode estar entre as que faltam.
  const answered = ({ replies }: Comment) => Boolean(replies?.paging?.next) || replies?.data.some(reply => ours(reply.from));
  const missing = new Map<string, Comment & { mediaId: string }>();
  let failure: unknown;
  for (const mediaId of await watchedPosts(account, token)) {
    try {
      for (const item of await readComments(mediaId, token, since)) {
        const at = item.timestamp.getTime();
        if (at < since || at > Date.now() - GRACE || item.hidden || ours(item.from) || answered(item)) continue;
        missing.set(item.id, { ...item, mediaId });
      }
    } catch (error) {
      failure ??= error;
      if (error instanceof GraphError && RATE_LIMITS.includes(error.code)) break;
    }
  }
  if (missing.size) {
    const known = await db.select({ id: events.metaEventId }).from(events)
      .where(and(eq(events.accountId, account.id), inArray(events.metaEventId, [...missing.keys()])));
    for (const { id } of known) missing.delete(id!);
  }
  const next = [...missing.values()].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime()).slice(0, MAX_NEW);
  // O worker põe na fila os eventos pendentes. Um aviso atrasado da Meta encontra o comentário já registrado.
  const saved = next.length ? await db.transaction(async tx => {
    // A leitura demora. Se a conta foi desconectada ou trocou de acesso, a próxima rodada decide de novo.
    const [current] = await tx.select().from(accounts).where(eq(accounts.id, account.id)).for('share');
    if (!current?.isActive || current.igAccessToken !== account.igAccessToken) return [];
    return tx.insert(events).values(next.map(item => ({
    accountId: account.id, eventType: 'comment', status: 'pending', metaEventId: item.id, metaObjectId: item.mediaId,
    fromIgUserId: item.from.id, fromUsername: item.from.username ?? null, rawText: item.text ?? null,
    rawPayload: { recovered: item.timestamp.toISOString() }
  }))).onConflictDoNothing({ target: [events.accountId, events.metaEventId] }).returning({ id: events.id });
  }) : [];
  if (failure) throw failure;
  return saved.length;
}

const withRules = async (waiting: boolean) => process.env.MANOCHAT_MODE !== 'live' ? [] : (await db.selectDistinct({ id: accounts.id }).from(accounts)
  .innerJoin(keywords, eq(keywords.accountId, accounts.id))
  .where(and(eq(accounts.isActive, true), eq(keywords.isActive, true),
    waiting ? eq(keywords.mediaId, NEXT_POST) : sql`${keywords.mediaId} is distinct from ${NEXT_POST}`))).map(row => row.id);

/** Registra os comentários das últimas 24 horas que a Meta não avisou. */
export async function recoverComments() {
  if (!recoveryEnabled()) return 0;
  const ids = await withRules(false);
  return ids.length ? (await eachConnected(recover, ids)).reduce((sum, count) => sum + count, 0) : 0;
}

const refusedAt = new Map<string, number>();

/** Prende cada regra em espera à primeira publicação feita depois que ela foi salva. */
export async function bindNextPosts() {
  // Insistir depois de uma recusa prolonga o bloqueio da Meta.
  const ids = (await withRules(true)).filter(id => (refusedAt.get(id) ?? 0) < Date.now() - 10 * MINUTE);
  for (const id of ids) refusedAt.set(id, Date.now());
  if (ids.length) await eachConnected(async (account, token) => {
    await syncAccountMedia(account, token, 1);
    await db.transaction(async tx => {
      const bound = await tx.execute<{ media_id: string; since: string }>(sql`
        with found as (select k.id, (
            select m.id from ig_media m where m.account_id = k.account_id and m.posted_at > k.updated_at
              and not exists (select 1 from keywords same where same.account_id = k.account_id and same.primary_term = k.primary_term and same.media_id = m.id)
            order by m.posted_at limit 1) as media_id
          from keywords k where k.account_id = ${account.id} and k.is_active and k.media_id = ${NEXT_POST} for update of k)
        update keywords set media_id = found.media_id from found
        where keywords.id = found.id and found.media_id is not null
        returning keywords.media_id, keywords.updated_at as since`);
      // Quem comentou antes da ligação volta à fila.
      for (const { media_id, since } of bound) {
        await tx.update(events).set({
          status: 'pending', processedAt: null, receivedAt: sql`now()`,
          // Preserva a data do comentário, para que nenhuma outra regra alcance o que veio antes dela.
          rawPayload: sql`jsonb_build_object('since', ${events.receivedAt}) || coalesce(${events.rawPayload}, '{}')`
        }).where(and(
          eq(events.accountId, account.id), eq(events.metaObjectId, media_id), eq(events.eventType, 'comment'),
          eq(events.status, 'no_match'), sql`${events.receivedAt} > greatest(${since}::timestamptz, now() - interval '24 hours')`));
      }
    });
    refusedAt.delete(account.id);
  }, ids);
}
