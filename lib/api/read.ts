import { and, asc, eq, gt, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accountDays, accounts, db, igMedia, keywords } from '@/lib/db';
import { APP_TIME_ZONE } from '@/lib/format-date';
import { activeButtons } from '@/lib/links';
import { summarizeDays } from '@/lib/metrics-summary';
import { NEXT_POST } from '@/lib/next-post';
import { listPosts, POST_ORDERS } from '@/lib/posts';
import { funnel, reportResults } from '@/lib/results';

/** Pedido válido que aponta para algo que não existe. */
export class NotFound extends Error {}

/** Código do banco para o registro. A mensagem inteira traria a consulta. */
export const failureCode = (error: unknown) => (error as { cause?: { code?: string } } | null)?.cause?.code ?? null;

const account = z.string().trim().max(100).regex(/^@?[\w.]+$/).optional().describe('Nome de usuário ou ID profissional da conta. Sem ele, entram todas.');
const days = z.coerce.number().int().min(1).max(90).default(30).describe('Dias do período, contando hoje.');
const page = z.coerce.number().int().min(1).max(10_000).default(1);
const PAGE_SIZE = 50;

async function find(wanted?: string) {
  const name = wanted?.replace(/^@/, '').toLowerCase();
  const list = await db.select({
    id: accounts.id, username: accounts.igUsername, igUserId: accounts.igUserId,
    // A mesma condição que o painel mostra como conta ativa.
    active: sql<boolean>`${and(eq(accounts.isActive, true), or(isNull(accounts.tokenExpiresAt), gt(accounts.tokenExpiresAt, sql`now()`)))}`
  }).from(accounts).where(name ? or(sql`lower(${accounts.igUsername}) = ${name}`, eq(accounts.igUserId, name)) : undefined)
    .orderBy(asc(accounts.createdAt), asc(accounts.id));
  if (name && !list.length) throw new NotFound('account_not_found');
  return list;
}
const startOf = (n: number) => sql`(now() at time zone ${APP_TIME_ZONE})::date - ${n - 1}::int`;
const sinceOf = async (n: number) => {
  const [row] = await db.execute(sql`select ((${startOf(n)})::timestamp at time zone ${APP_TIME_ZONE}) as since`);
  return new Date(row.since as string);
};

const rule = {
  id: keywords.id, account: accounts.igUsername, term: keywords.primaryTerm, variations: keywords.variations, active: keywords.isActive,
  scope: sql<'all' | 'next_post' | 'post'>`case when ${keywords.mediaId} is null then 'all' when ${keywords.mediaId} = ${NEXT_POST} then 'next_post' else 'post' end`,
  post: igMedia.permalink, sent: keywords.timesSent, lastSentAt: keywords.lastSentAt
};
const rules = <T extends object>(extra: T) => db.select({ ...rule, ...extra as {} }).from(keywords).innerJoin(accounts, eq(accounts.id, keywords.accountId))
  .leftJoin(igMedia, and(eq(igMedia.accountId, keywords.accountId), eq(igMedia.id, keywords.mediaId)));

// O painel e o webhook usam as mesmas conexões com o banco, e uma leitura longa não pode ocupar todas.
// ponytail: fila deste processo, trocar por um pool próprio se o painel passar a ter várias instâncias.
let free = 2;
const waiting: (() => void)[] = [];
async function inTurn<R>(work: () => Promise<R>) {
  if (free) free--; else await new Promise<void>(resolve => waiting.push(resolve));
  try { return await work(); } finally {
    const next = waiting.shift();
    if (next) next(); else free++;
  }
}

const tool = <T extends z.ZodObject>(name: string, resource: string, description: string, input: T, run: (input: z.output<T>) => Promise<object>) =>
  ({ name, resource, description, input, run: async (value: unknown) => { const parsed = input.parse(value); return inTurn(() => run(parsed)); } });

/** Tudo o que uma chave de leitura alcança. Nenhuma consulta devolve mensagens recebidas, visitantes, tokens ou endereços de relatório. */
export const reads = [
  tool('list_accounts', 'accounts', 'Contas do Instagram conectadas, com seguidores e variação no período.', z.strictObject({ account, days }),
    async input => {
      const list = await find(input.account);
      const rows = list.length ? await db.select().from(accountDays).where(and(inArray(accountDays.accountId, list.map(item => item.id)),
        gte(accountDays.day, sql`${startOf(input.days)}`))).orderBy(asc(accountDays.day)) : [];
      return { accounts: list.map(({ id, username, active }) => {
        const { followers, change, newFollowers } = summarizeDays(rows.filter(row => row.accountId === id));
        return { username, active, followers, followersChange: change, newFollowers };
      }) };
    }),
  tool('get_summary', 'summary', 'Funil do período: mensagens recebidas, pedidos reconhecidos, respostas enviadas, com botões, com clique, retidas e com falha.',
    z.strictObject({ account, days }),
    async input => {
      const [chosen] = input.account ? await find(input.account) : [];
      return { days: input.days, ...await funnel(await sinceOf(input.days), chosen?.id) };
    }),
  tool('list_rules', 'rules', `Regras de resposta, da mais usada à menos usada, em páginas de ${PAGE_SIZE}. Use get_rule para ver a mensagem e os resultados de uma delas.`,
    z.strictObject({ account, page }),
    async input => {
      const list = await find(input.account);
      const where = inArray(keywords.accountId, list.map(item => item.id));
      const total = list.length ? await db.$count(keywords, where) : 0;
      return { total, page: input.page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
        rules: total ? await rules({}).where(where).orderBy(sql`${keywords.timesSent} desc`, asc(keywords.id)).limit(PAGE_SIZE).offset((input.page - 1) * PAGE_SIZE) : [] };
    }),
  tool('get_rule', 'rule', 'Uma regra completa, com mensagem, botões e etapas, e os resultados dela no período por dia, por origem e por botão.',
    z.strictObject({ id: z.uuid().describe('ID devolvido por list_rules.'), days }),
    async input => {
      const [found] = await rules({
        message: keywords.dmMessage, publicReply: keywords.replyText, sendMode: keywords.intentMode, typoTolerance: keywords.fuzzyEnabled,
        openingMessage: keywords.openingMessage, openingButton: keywords.openingButton, followMessage: keywords.followMessage, followButton: keywords.followButton,
        secondMessage: keywords.secondMessage, secondDelayMin: keywords.secondDelayMin
      }).where(eq(keywords.id, input.id));
      if (!found) throw new NotFound('rule_not_found');
      const [buttons, results] = await Promise.all([activeButtons(db, input.id), reportResults(input.id, input.days)]);
      return { rule: { ...found, buttons: buttons.map(({ title, url }) => ({ title, url })) }, days: input.days, results };
    }),
  tool('list_posts', 'posts', 'Publicações do período com as métricas do Instagram e as DMs que cada uma gerou. Um valor null significa que a Meta não informou.',
    z.strictObject({ account, days, order: z.enum(POST_ORDERS).optional().describe('Métrica usada na ordem. Sem ela, da mais nova à mais antiga.'),
      limit: z.coerce.number().int().min(1).max(PAGE_SIZE).default(20) }),
    async input => {
      const list = await find(input.account);
      const posts = list.length ? await listPosts(list.map(item => item.id), await sinceOf(input.days), input.order ?? null, input.limit) : [];
      return { days: input.days, posts: posts.map(({ accountId: _, shortcode: __, ...post }) => post) };
    })
];
