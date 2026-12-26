import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { asc } from 'drizzle-orm';
import { accounts, db, igMedia, keywords, links } from '@/lib/db';
import { importRules } from '@/app/(admin)/keywords/actions';
import { MAX_FILE } from '@/lib/rules-csv';

let session: unknown = null;
vi.mock('next-auth', () => ({ getServerSession: async () => session }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

let mine: string;
const send = (rules: string, accountId = mine) => { const form = new FormData(); form.set('accountId', accountId); form.set('rules', rules); return importRules(form); };
const saved = () => db.select().from(keywords).orderBy(asc(keywords.primaryTerm));

beforeEach(async () => {
  await db.delete(accounts);
  session = { user: { id: '1', role: 'member' } };
  const rows = await db.insert(accounts).values(['um', 'dois'].map((igUsername, i) => ({ igUserId: '90' + i, igUsername, igAccessToken: '', metaAppId: '1', webhookVerifyToken: 'v' + i }))).returning();
  mine = rows[0].id;
  await db.insert(igMedia).values(rows.map((account, i) => ({ id: 'post-' + i, accountId: account.id, shortcode: 'Post' + i, permalink: `https://www.instagram.com/p/Post${i}/`, mediaType: 'IMAGE', timestamp: new Date() })));
});
afterAll(async () => { await db.delete(accounts); });

it('cria as regras pausadas, com botões e publicação, na conta escolhida', async () => {
  expect(await send('palavra;mensagem;publicação;botão 1;link 1\nGuia;Aqui está;https://www.instagram.com/p/Post0/;Abrir;https://example.org/a\nguia;Outra;;;')).toEqual({ created: 2, problems: [] });
  const rules = await saved();
  expect(rules.map(rule => [rule.accountId, rule.primaryTerm, rule.mediaId, rule.isActive])).toEqual(expect.arrayContaining([[mine, 'guia', 'post-0', false], [mine, 'guia', null, false]]));
  expect(await db.select().from(links)).toMatchObject([{ accountId: mine, title: 'Abrir', url: 'https://example.org/a', position: 0 }]);
});

it('não cria nada quando uma linha tem problema', async () => {
  await db.insert(keywords).values({ accountId: mine, primaryTerm: 'agenda', dmMessage: 'Original' });
  for (const [bad, row] of [['agenda;Trocada', 3], ['livre;Repetida', 3], [';Sem palavra', 3], ['preço;', 3]] as const) {
    const { created, problems } = await send('palavra;mensagem\nlivre;Oi\n' + bad);
    expect([created, problems.map(problem => problem.row)]).toEqual([0, [row]]);
  }
  // A publicação da outra conta não pode ser usada aqui.
  expect(await send('palavra;mensagem;publicacao\nlivre;Oi;https://www.instagram.com/p/Post1/')).toMatchObject({ created: 0, problems: [{ row: 2, text: expect.stringContaining('não achei') }] });
  expect(await saved()).toMatchObject([{ primaryTerm: 'agenda', dmMessage: 'Original' }]);
});

it('duas importações iguais ao mesmo tempo criam um conjunto', async () => {
  const text = 'palavra;mensagem\na;Um\nb;Dois';
  const results = await Promise.all([send(text), send(text)]);
  expect(results.map(result => result.created).sort()).toEqual([0, 2]);
  expect(await saved()).toHaveLength(2);
});

it('duas importações em ordens opostas não travam uma à outra', async () => {
  const lines = Array.from({ length: 200 }, (_, i) => `termo ${i};Oi`), text = (rows: string[]) => ['palavra;mensagem', ...rows].join('\n');
  for (let i = 0; i < 3; i++) {
    const results = await Promise.all([send(text(lines)), send(text(lines.toReversed()))]);
    expect(results.map(result => result.created).sort()).toEqual([0, 200]);
    // Os problemas continuam na ordem da planilha.
    const rows = results.find(result => !result.created)!.problems.map(problem => problem.row);
    expect(rows).toEqual(rows.toSorted((a, b) => a - b));
    await db.delete(keywords);
  }
});

it('exige acesso, uma conta existente e um tamanho razoável', async () => {
  const text = 'palavra;mensagem\na;Um';
  await expect(send(text, crypto.randomUUID())).rejects.toThrow('Conta não encontrada');
  await expect(send(text, "' or 1=1")).rejects.toThrow();
  await expect(send(text + 'x'.repeat(MAX_FILE))).rejects.toThrow();
  expect(await send(text + '\0')).toMatchObject({ created: 0, problems: [{ row: 1, text: expect.stringContaining('não são texto') }] });
  session = null;
  await expect(send(text)).rejects.toThrow();
  expect(await saved()).toEqual([]);
});
