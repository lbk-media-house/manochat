import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { accounts, db, events, igMedia, keywords, linkSends, links } from '@/lib/db';

const { session } = vi.hoisted(() => ({ session: { user: { email: 'admin@example.org' } as object | null } }));
vi.mock('next-auth', () => ({ getServerSession: async () => session.user && { user: session.user } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('404'); } }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children?: unknown }) => createElement('a', { href, ...rest }, children as never) }));

import { shareReport } from '@/app/(admin)/keywords/actions';
import ResultsPage from '@/app/(admin)/keywords/[id]/results/page';
import { GET } from '@/app/(admin)/keywords/[id]/results/csv/route';
import ReportPage from '@/app/reports/[token]/page';
import { forgetReports, ruleResults } from '@/lib/results';
import { fromToken, toToken } from '@/lib/token';

const ids: Record<string, string> = {};
const ago = (days: number) => new Date(Date.now() - days * 86400000);

async function event(keywordId: string, over: Partial<typeof events.$inferInsert> = {}, clicks?: number[]) {
  const [rule] = await db.select().from(keywords).where(eq(keywords.id, keywordId));
  const [{ id }] = await db.insert(events).values({ accountId: rule.accountId, eventType: 'comment', status: 'matched_sent', metaObjectId: 'colab', metaEventId: randomUUID(),
    fromIgUserId: '42', fromUsername: 'pessoa.exemplo', rawText: 'texto particular', matchedKeywordId: keywordId, rawPayload: {}, receivedAt: ago(1), ...over }).returning();
  if (!clicks) return;
  const buttons = await db.select().from(links).where(eq(links.keywordId, keywordId)).orderBy(links.position);
  await db.insert(linkSends).values(clicks.map((n, i) => ({ eventId: id, linkId: buttons[i].id, delivered: true, clicks: n })));
}

beforeEach(async () => {
  vi.stubEnv('NEXTAUTH_URL', 'https://chat.example.org');
  session.user = { email: 'admin@example.org' };
  forgetReports();
  await db.delete(accounts);
  for (const name of ['um', 'dois']) {
    const [account] = await db.insert(accounts).values({ igUserId: name, igUsername: 'conta_' + name, igAccessToken: 'x', metaAppId: '1', webhookVerifyToken: 'v' }).returning();
    // As duas contas têm a mesma publicação em colaboração.
    await db.insert(igMedia).values({ accountId: account.id, id: 'colab', shortcode: 'DemoPost101', permalink: 'https://www.instagram.com/p/DemoPost101/', caption: '<b>Colab</b> de ' + name });
    const [rule] = await db.insert(keywords).values({ accountId: account.id, primaryTerm: 'guia', dmMessage: 'Mensagem particular' }).returning();
    ids[name] = rule.id;
    await db.insert(links).values([
      { accountId: account.id, keywordId: rule.id, position: 0, title: 'Abrir o guia', url: 'https://example.org/guia?segredo=1' },
      { accountId: account.id, keywordId: rule.id, position: 1, title: 'Ver a turma', url: 'https://example.net/turma' }
    ]);
  }
  await event(ids.um, {}, [3, 1]);
  await event(ids.um, {}, [0, 0]);
  await event(ids.um, { eventType: 'dm', metaObjectId: null, receivedAt: ago(10) });
  await event(ids.um, { status: 'held' });
  await event(ids.um, { status: 'deduped' });
  await event(ids.um, { status: 'matched_failed' });
  await event(ids.um, { receivedAt: ago(40) }, [1, 1]);
  await event(ids.dois, {}, [1, 0]);
});
afterEach(async () => { vi.unstubAllEnvs(); await db.delete(accounts); });

const params = (values: object) => ({ params: Promise.resolve(values) }) as never;
const page = async (id: string, range?: string) => renderToStaticMarkup(await ResultsPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({ range }) }));
const report = async (token: string, range?: string) => renderToStaticMarkup(await ReportPage({ params: Promise.resolve({ token }), searchParams: Promise.resolve({ range }) }));
const tokenOf = async (id: string) => {
  const [rule] = await db.select().from(keywords).where(eq(keywords.id, id));
  return rule.reportToken && toToken(rule.reportToken);
};

it('conta pedidos, envios e cliques da regra no período', async () => {
  const month = await ruleResults(ids.um, 30);
  expect(month.total).toEqual({ matched: 6, sent: 3, linked: 2, clicked: 1, waiting: 0, held: 1, repeated: 1, failed: 1 });
  expect(month.days).toHaveLength(30);
  expect(month.days.filter(day => day.matched).map(day => [day.matched, day.sent, day.clicked])).toEqual([[1, 1, 0], [5, 2, 1]]);
  expect(month.origins.map(origin => [origin.type, origin.caption, origin.matched, origin.sent, origin.clicked]))
    .toEqual([['comment', '<b>Colab</b> de um', 5, 2, 1], ['dm', null, 1, 1, 0]]);
  expect(month.buttons.map(button => [button.title, button.sent, button.clicked])).toEqual([['Abrir o guia', 2, 1], ['Ver a turma', 2, 1]]);
  expect((await ruleResults(ids.dois, 30)).origins.map(origin => origin.caption)).toEqual(['<b>Colab</b> de dois']);
  // O dia anterior ao primeiro da lista fica fora também do total.
  await event(ids.um, { receivedAt: ago(7) });
  await event(ids.um, { receivedAt: ago(6) });
  const week = await ruleResults(ids.um, 7);
  expect([week.total.matched, week.days[0].matched]).toEqual([6, 1]);
  expect((await ruleResults(ids.um, 90)).total).toMatchObject({ matched: 9, clicked: 2 });
});

it('mantém os números de um botão retirado e esconde o que nunca foi enviado', async () => {
  const [first, second] = await db.select().from(links).where(eq(links.keywordId, ids.um)).orderBy(links.position);
  await db.update(links).set({ position: null }).where(eq(links.id, first.id));
  await db.insert(links).values({ accountId: first.accountId, keywordId: ids.um, position: null, title: 'Nunca enviado', url: 'https://example.org/x' });
  const results = await ruleResults(ids.um, 30);
  expect(results.buttons.map(button => [button.title, button.position])).toEqual([[second.title, 1], [first.title, null]]);
  // A tabela roda no navegador. O que chega a ela fica visível para quem abre o relatório.
  for (const id of [first.id, second.id, ids.um]) expect(JSON.stringify(results)).not.toContain(id);
});

it('uma mensagem sem confirmação de envio não entra na conta de cliques', async () => {
  await db.update(linkSends).set({ delivered: false });
  expect((await ruleResults(ids.um, 30)).total).toMatchObject({ linked: 0, clicked: 0 });
});

it('a página mostra só a regra pedida e recusa um endereço inválido', async () => {
  const html = await page(ids.um);
  expect(html).toContain('conta_um');
  expect(html).not.toContain('conta_dois');
  expect(html).toContain('&lt;b&gt;Colab');
  for (const id of ['x', randomUUID()]) await expect(page(id)).rejects.toThrow('404');
});

it('exporta os dias em CSV somente para quem entrou', async () => {
  const csv = (id: string, range = '7d') => GET(new NextRequest('https://chat.example.org/x?range=' + range), params({ id }));
  const answer = await csv(ids.um);
  expect(answer.headers.get('content-type')).toContain('text/csv');
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await answer.arrayBuffer());
  const lines = text.slice(0, -2).split('\r\n');
  expect(lines).toHaveLength(8);
  expect(lines[0]).toBe('\uFEFFDia;Pedidos;Enviadas;Com clique;Retidas;Repetidas;Falhas');
  expect(lines.filter(line => /;5;2;1;1;1;1$/.test(line))).toHaveLength(1);
  expect((await csv('x')).status).toBe(404);
  expect((await csv(randomUUID())).status).toBe(404);
  session.user = null;
  expect((await csv(ids.um)).status).toBe(401);
});

it('o relatório só abre enquanto o link existe', async () => {
  expect(await tokenOf(ids.um)).toBeNull();
  await shareReport(ids.um, true);
  const token = (await tokenOf(ids.um))!;
  await shareReport(ids.um, true);
  expect(await tokenOf(ids.um)).toBe(token);
  expect(await report(token)).toContain('conta_um');
  for (const other of [ids.um, toToken(ids.um), toToken(randomUUID()), '', 'x'.repeat(5000), '../' + token]) await expect(report(other)).rejects.toThrow('404');
  await shareReport(ids.um, false);
  await expect(report(token)).rejects.toThrow('404');
  await shareReport(ids.um, true);
  expect(await tokenOf(ids.um)).not.toBe(token);
  await expect(report(token)).rejects.toThrow('404');
});

it('o relatório não expõe pessoas, mensagens, destinos completos nem outra conta', async () => {
  await shareReport(ids.um, true);
  const html = await report((await tokenOf(ids.um))!, '90d');
  expect(html).toContain('Abrir o guia');
  expect(html).toContain('example.org');
  for (const secret of ['pessoa.exemplo', 'particular', 'segredo', 'conta_dois', ids.um]) expect(html).not.toContain(secret);
});

it('compartilhar exige sessão e não invalida um envio em curso', async () => {
  const [before] = await db.select().from(keywords).where(eq(keywords.id, ids.um));
  await shareReport(ids.um, true);
  const [after] = await db.select().from(keywords).where(eq(keywords.id, ids.um));
  expect(after.updatedAt).toEqual(before.updatedAt);
  session.user = null;
  await expect(shareReport(ids.um, false)).rejects.toThrow('unauthorized');
  expect(await tokenOf(ids.um)).not.toBeNull();
});

it('visitas seguidas ao relatório reaproveitam a leitura', async () => {
  await shareReport(ids.um, true);
  const token = (await tokenOf(ids.um))!;
  const first = await report(token);
  await event(ids.um);
  expect(await report(token)).toBe(first);
  forgetReports();
  expect(await report(token)).not.toBe(first);
});

it('o código do endereço corresponde a um único formato', () => {
  const id = randomUUID();
  expect(fromToken(toToken(id))).toBe(id);
  expect(fromToken(toToken(id) + '=')).toBeNull();
  const token = toToken(id);
  const accepted = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'].filter(last => fromToken(token.slice(0, -1) + last) === id);
  expect(accepted).toEqual([token.at(-1)]);
});
