import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { accountDays, accounts, db, events, igMedia } from '@/lib/db';
import { encrypt } from '@/lib/crypto';

const { chosen } = vi.hoisted(() => ({ chosen: { id: undefined as string | undefined } }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => chosen.id ? { value: chosen.id } : undefined }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children?: unknown }) => createElement('a', { href, ...rest }, children as never) }));

import MetricsPage from '@/app/(admin)/metrics/page';

const ids: string[] = [];
const ago = (days: number) => new Date(Date.now() - days * 86400000);

beforeEach(async () => {
  vi.stubEnv('MASTER_KEY', 'a'.repeat(64));
  vi.stubEnv('MANOCHAT_MODE', 'live');
  chosen.id = undefined;
  ids.length = 0;
  await db.delete(accounts);
  for (const [i, igUsername] of ['conta_um', 'conta_dois'].entries()) {
    const [{ id }] = await db.insert(accounts).values({ igUserId: '10' + i, igUsername, igAccessToken: encrypt('ficticio'), metaAppId: '1',
      webhookVerifyToken: 'v', createdAt: ago(5 - i), metricsAllowed: i === 0 }).returning();
    ids.push(id);
    await db.insert(accountDays).values([{ accountId: id, day: ago(3).toISOString().slice(0, 10), followers: 1000 }, { accountId: id, day: ago(1).toISOString().slice(0, 10), followers: 1010 + i }]);
    await db.insert(igMedia).values([
      // As duas contas têm a mesma publicação em colaboração.
      { accountId: id, id: 'colab', shortcode: 'DemoPost101', permalink: 'https://www.instagram.com/p/DemoPost101/', caption: 'Colab de ' + igUsername, postedAt: ago(1), views: i ? null : 50, likes: i ? null : 7, metricsAt: ago(0) },
      { accountId: id, id: 'antiga' + i, shortcode: 'DemoPost10' + (2 + i), permalink: 'https://www.instagram.com/p/DemoPost102/', caption: '<b>Mais vista</b> ' + igUsername, postedAt: ago(20), views: 900 + i, metricsAt: ago(0) },
      { accountId: id, id: 'fora' + i, shortcode: 'DemoPost10' + (4 + i), permalink: 'https://www.instagram.com/p/DemoPost104/', caption: 'Fora do período', postedAt: ago(60), views: 99999, metricsAt: ago(0) }
    ]);
    for (let n = 0; n <= i; n++) await db.insert(events).values({ accountId: id, eventType: 'comment', status: 'matched_sent', metaObjectId: 'colab', fromIgUserId: '42', metaEventId: randomUUID(), rawPayload: {} });
    await db.insert(events).values({ accountId: id, eventType: 'comment', status: 'no_match', metaObjectId: 'colab', fromIgUserId: '42', metaEventId: randomUUID(), rawPayload: {} });
  }
});
afterAll(async () => { vi.unstubAllEnvs(); await db.delete(accounts); });

const render = async (params: Record<string, unknown> = {}) => renderToStaticMarkup(await MetricsPage({ searchParams: Promise.resolve(params) }));
const rows = (html: string) => [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map(([, row]) => [...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map(([, cell]) => cell.replace(/<[^>]+>/g, '')))
  .filter(cells => cells.length > 8);

it('reúne as contas sem misturar a mesma publicação nem os envios', async () => {
  const html = await render();
  expect(rows(html).filter(row => row[0].startsWith('Colab')).map(row => [row[1], row[3], row[5], row.at(-1)]).sort())
    .toEqual([['@conta_dois', '-', '-', '2'], ['@conta_um', '50', '7', '1']]);
  expect(html).toContain('2.021');
  expect(html).toContain('O token de @conta_dois não tem acesso às métricas');
  expect(html).not.toContain('Fora do período');
});

it('mostra só a conta escolhida e escapa a legenda', async () => {
  chosen.id = ids[0];
  const html = await render();
  expect(html).toContain('conta_um');
  expect(html).not.toContain('conta_dois');
  expect(html).toContain('&lt;b&gt;Mais vista&lt;/b&gt;');
  expect(html).not.toContain('<b>Mais');
});

it('ordena por uma coluna conhecida, com o que falta no fim, e ignora o resto', async () => {
  chosen.id = ids[1];
  expect(rows(await render({ sort: 'views' })).map(row => row[2])).toEqual(['901', '-']);
  const initial = rows(await render());
  expect(initial.map(row => row[2])).toEqual(['-', '901']);
  for (const params of [{ sort: 'constructor' }, { sort: 'views desc; drop table accounts' }, { sort: ['views', 'reach'] }, { page: '-3' }, { page: '1e9' }, { page: 'x' }, { range: '__proto__' }]) {
    expect(rows(await render(params))).toEqual(initial);
  }
});

it('não mostra números na homologação', async () => {
  vi.stubEnv('MANOCHAT_MODE', 'test');
  const html = await render();
  expect(html).toContain('desativadas');
  expect(html).not.toContain('conta_um');
});
