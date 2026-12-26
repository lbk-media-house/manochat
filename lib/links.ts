import { and, asc, count, eq, gt, isNotNull, sql } from 'drizzle-orm';
import { db, links, linkSends, type Link, type Transaction } from '@/lib/db';

type Button = { id?: string; title: string; url: string };

export const activeButtons = (tx: Transaction | typeof db, keywordId: string) => tx.select().from(links)
  .where(and(eq(links.keywordId, keywordId), isNotNull(links.position))).orderBy(asc(links.position));

/** Um botão mantido conserva o ID, para que os cliques e os endereços já enviados continuem ligados a ele. */
export async function saveButtons(tx: Transaction, accountId: string, keywordId: string, buttons: Button[]) {
  const kept = await activeButtons(tx, keywordId);
  await tx.update(links).set({ position: null }).where(eq(links.keywordId, keywordId));
  for (const [position, { id, title, url }] of buttons.entries()) {
    const match = kept.findIndex(link => id ? link.id === id : link.url === url);
    if (match >= 0) await tx.update(links).set({ position, title, url }).where(eq(links.id, kept.splice(match, 1)[0].id));
    else await tx.insert(links).values({ accountId, keywordId, position, title, url });
  }
}

/** Gera os endereços de uma mensagem. A contagem só começa depois de `delivered`. */
export async function trackedButtons(eventId: string, buttons: Link[]) {
  if (!buttons.length) return [];
  const base = process.env.NEXTAUTH_URL;
  if (!base) return buttons;
  const rows = await db.insert(linkSends).values(buttons.map(link => ({ eventId, linkId: link.id })))
    .onConflictDoUpdate({ target: [linkSends.eventId, linkSends.linkId], set: { delivered: false } }).returning();
  const ids = new Map(rows.map(row => [row.linkId, row.id]));
  return buttons.map(({ id, title }) => ({ title, url: new URL('/r/' + toToken(ids.get(id)!), base).href }));
}

const toToken = (id: string) => Buffer.from(id.replaceAll('-', ''), 'hex').toString('base64url');

/** Destino do endereço enviado. Só devolve o que está cadastrado. */
export async function openLink(token: string, click: boolean) {
  if (!/^[\w-]{22}$/.test(token)) return null;
  const id = Buffer.from(token, 'base64url').toString('hex');
  if (!click) {
    const [link] = await db.select({ url: links.url }).from(linkSends).innerJoin(links, eq(links.id, linkSends.linkId)).where(eq(linkSends.id, id));
    return link?.url ?? null;
  }
  const [link] = await db.update(linkSends).set({ clicks: sql`${linkSends.clicks} + 1` })
    .from(links).where(and(eq(linkSends.id, id), eq(links.id, linkSends.linkId))).returning({ url: links.url });
  return link?.url ?? null;
}

/** Quantas mensagens tiveram clique em cada botão da regra. */
export async function buttonClicks(keywordId: string) {
  const rows = await db.select({ id: linkSends.linkId, people: count() }).from(linkSends).innerJoin(links, eq(links.id, linkSends.linkId))
    .where(and(eq(links.keywordId, keywordId), eq(linkSends.delivered, true), gt(linkSends.clicks, 0))).groupBy(linkSends.linkId);
  return new Map(rows.map(row => [row.id, row.people]));
}

/** Mensagens com botões enviadas por regra e quantas tiveram ao menos um clique. */
export async function ruleClicks(accountId?: string) {
  // ponytail: soma todo o histórico a cada visita, guardar totais por regra se a lista ficar lenta com milhões de envios.
  const rows = await db.select({
    id: links.keywordId,
    sent: sql<number>`count(distinct ${linkSends.eventId})::int`,
    clicked: sql<number>`(count(distinct ${linkSends.eventId}) filter (where ${linkSends.clicks} > 0))::int`
  }).from(linkSends).innerJoin(links, eq(links.id, linkSends.linkId))
    .where(and(eq(linkSends.delivered, true), isNotNull(links.keywordId), accountId ? eq(links.accountId, accountId) : undefined))
    .groupBy(links.keywordId);
  return new Map(rows.map(({ id, sent, clicked }) => [id!, { sent, clicked }]));
}
