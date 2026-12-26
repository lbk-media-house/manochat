import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { eq, sql } from 'drizzle-orm';
import { accounts, db, events, keywords, linkSends, links } from '@/lib/db';

const { chosen } = vi.hoisted(() => ({ chosen: { id: undefined as string | undefined } }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => chosen.id ? { value: chosen.id } : undefined }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children?: unknown }) => createElement('a', { href, ...rest }, children as never) }));

import OverviewPage from '@/app/(admin)/page';
import StatusPage from '@/app/(admin)/status/page';
import { GET } from '@/app/api/health/route';
import { readHealth } from '@/lib/health';
import { funnel } from '@/lib/results';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60000);
const all = { since: ago(60 * 24) };
let first: string;
let second: string;
let rule: string;
let link: string;

const beat = (at = new Date()) => db.execute(sql`insert into ops_heartbeat values ('worker', ${at.toISOString()}::timestamptz) on conflict (name) do update set at = excluded.at`);
async function event(over: Partial<typeof events.$inferInsert> = {}, clicks?: number) {
  const [{ id }] = await db.insert(events).values({ accountId: first, eventType: 'comment', status: 'no_match', metaEventId: randomUUID(), fromIgUserId: '42', fromUsername: 'pessoa.exemplo',
    rawText: 'texto particular', rawPayload: {}, receivedAt: ago(30), processedAt: ago(30), ...over }).returning();
  if (clicks !== undefined) await db.insert(linkSends).values({ eventId: id, linkId: link, delivered: true, clicks });
}
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const overview = async (params = {}) => text(renderToStaticMarkup(await OverviewPage({ searchParams: Promise.resolve(params) })));
const status = async () => text(renderToStaticMarkup(await StatusPage()));

beforeEach(async () => {
  vi.stubEnv('MANOCHAT_MODE', 'live');
  chosen.id = undefined;
  await db.delete(accounts);
  await db.execute(sql`create table if not exists ops_heartbeat (name text primary key, at timestamptz not null default now())`);
  await beat();
  [first, second] = (await db.insert(accounts).values(['um', 'dois'].map(name => ({ igUserId: name, igUsername: 'conta_' + name, igAccessToken: 'x', metaAppId: '1',
    webhookVerifyToken: 'v', validatedAt: new Date(), createdAt: ago(name === 'um' ? 9 : 8) }))).returning()).map(row => row.id);
  [{ id: rule }] = await db.insert(keywords).values({ accountId: first, primaryTerm: 'guia', dmMessage: 'Oi' }).returning();
  [{ id: link }] = await db.insert(links).values({ accountId: first, keywordId: rule, position: 0, title: 'Abrir', url: 'https://example.org' }).returning();
});
afterEach(async () => { vi.unstubAllEnvs(); await db.delete(accounts); await db.execute(sql`delete from ops_heartbeat`); });

it('acompanha da mensagem recebida ao clique, por conta', async () => {
  await event();
  await event({ status: 'self_ignored' });
  await event({ status: 'matched_sent', matchedKeywordId: rule }, 2);
  await event({ status: 'matched_sent', matchedKeywordId: rule, decisionReason: 'forcado' }, 0);
  await event({ status: 'held', matchedKeywordId: rule });
  await event({ status: 'matched_failed', matchedKeywordId: rule });
  await event({ status: 'matched_sent', matchedKeywordId: rule, receivedAt: ago(60 * 48) }, 1);
  await event({ accountId: second });
  expect(await funnel(all.since)).toEqual({ received: 6, matched: 4, sent: 2, linked: 2, clicked: 1, held: 1, released: 1, failed: 1 });
  expect(await funnel(all.since, second)).toMatchObject({ received: 1, matched: 0 });
  // Um endereço criado para um envio que a Meta não confirmou fica fora da proporção.
  const [{ id: extra }] = await db.insert(links).values({ accountId: first, keywordId: rule, position: 1, title: 'Outro', url: 'https://example.org/2' }).returning();
  const [plain] = await db.insert(events).values({ accountId: first, eventType: 'dm', status: 'matched_sent', matchedKeywordId: rule, fromIgUserId: '43', rawPayload: {}, receivedAt: ago(20) }).returning();
  await db.insert(linkSends).values({ eventId: plain.id, linkId: extra, clicks: 1 });
  const html = await overview();
  expect(html).toMatch(/Mensagens recebidas.* 7 .*Pedidos.* 5 .*Respostas enviadas.* 3 .*Com clique.* 1 /);
  expect(html).toMatch(/guia (@conta_um ){2}3 1 \(50%\)/);
  chosen.id = second;
  expect(await overview()).toMatch(/Mensagens recebidas.* 1 /);
});

it('mantém o pedido na conta depois que a regra é excluída', async () => {
  await event({ status: 'matched_sent', matchedKeywordId: rule }, 1);
  await db.delete(keywords).where(eq(keywords.id, rule));
  expect(await funnel(all.since)).toMatchObject({ matched: 1, sent: 1, clicked: 1 });
});

it('o diagnóstico aponta cada causa que a saúde acusa', async () => {
  expect((await GET()).status).toBe(200);
  expect(await status()).toContain('Tudo funcionando');
  const cases: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
    ['O processamento parou', () => beat(ago(11)), () => beat()],
    ['O processamento ainda não começou', () => db.execute(sql`delete from ops_heartbeat`), () => beat()],
    ['1 pedido parado na fila', () => event({ status: 'pending', receivedAt: ago(16), processedAt: null }), () => db.delete(events)],
    ['3 falhas de envio na última hora', async () => { for (let i = 0; i < 3; i++) await event({ status: 'matched_failed' }); }, () => db.delete(events)],
    ['@conta_dois O acesso venceu', () => db.update(accounts).set({ tokenExpiresAt: ago(1) }).where(eq(accounts.id, second)), () => db.update(accounts).set({ tokenExpiresAt: null })],
    ['@conta_dois A Meta não confirma a conta', () => db.update(accounts).set({ validatedAt: ago(91) }).where(eq(accounts.id, second)), () => db.update(accounts).set({ validatedAt: new Date() })],
    ['@conta_dois A conta foi conectada em outra configuração', () => db.update(accounts).set({ igLogin: 'unified' }).where(eq(accounts.id, second)), () => db.update(accounts).set({ igLogin: 'instagram' })]
  ];
  for (const [message, breakIt, fix] of cases) {
    await breakIt();
    const response = await GET();
    expect([message, response.status]).toEqual([message, 503]);
    expect(Object.keys(await response.json())).toEqual(['ok', 'version']);
    expect(await status()).toContain(message);
    expect(await overview()).toContain('Precisa de atenção');
    await fix();
    expect([message, (await GET()).status]).toEqual([message, 200]);
  }
});

it('acusa a falta de contas e ignora a que foi desconectada', async () => {
  await db.update(accounts).set({ isActive: false, tokenExpiresAt: ago(1) }).where(eq(accounts.id, second));
  expect((await readHealth()).ok).toBe(true);
  expect(await status()).not.toContain('conta_dois');
  await db.update(accounts).set({ isActive: false });
  expect((await GET()).status).toBe(503);
  expect(await status()).toContain('Nenhuma conta ativa');
});

it('avisa sobre um token perto do vencimento sem acusar falha', async () => {
  await db.update(accounts).set({ tokenExpiresAt: new Date(Date.now() + 3 * 86400000) }).where(eq(accounts.id, first));
  expect((await GET()).status).toBe(200);
  expect(await status()).toContain('O acesso vence em');
});

it('lista as falhas recentes sem mostrar a mensagem recebida', async () => {
  await event({ status: 'matched_failed', statusDetail: 'token invalid' });
  await event({ status: 'matched_failed', statusDetail: 'Falha ao enviar a mensagem', receivedAt: ago(60 * 24 * 8), processedAt: ago(60 * 24 * 8) });
  const html = await status();
  expect(html).toContain('O token não foi aceito');
  expect(html).not.toContain('Falha ao enviar a mensagem');
  expect(html).not.toContain('particular');
});
