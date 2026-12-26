import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { accounts, db, events, users } from '@/lib/db';
import { installation } from '@/lib/ig/installation';
import { connectedMode, matchingInstallation } from '@/lib/test-visitors';

const MINUTE = 60_000;
const within = (at: Date | null, minutes: number) => at !== null && at.getTime() > Date.now() - minutes * MINUTE;

/** O que a verificação de saúde examina. A rota pública informa só `ok`, e o painel mostra as causas. */
export async function readHealth() {
  // O worker cria a tabela na primeira execução.
  const beats = await db.execute(sql`select at from ops_heartbeat where name = 'worker'`).catch(() => []) as unknown as { at: string }[];
  const at = beats.length ? new Date(beats[0].at) : null;
  const [work] = await db.execute(sql`select
    (select count(*)::int from events where status = 'pending' and greatest(received_at, tapped_at) < now() - interval '15 minutes') as stuck,
    (select count(*)::int from events e join accounts a on a.id = e.account_id and a.is_active
      where e.status = 'matched_failed' and e.processed_at > now() - interval '1 hour') as failures`) as unknown as { stuck: number; failures: number }[];
  const demo = process.env.MANOCHAT_MODE === 'demo';
  const all = await db.select().from(accounts).orderBy(accounts.createdAt);
  // Uma instalação nova funciona, só espera a primeira conta. Já uma que teve contas e ficou sem nenhuma ativa pede atenção.
  const waiting = process.env.MANOCHAT_MODE === 'live' && !all.length;
  const list = all.filter(account => account.isActive && (account.igUserId === 'demo') === demo)
    .map(account => ({
      id: account.id, igUsername: account.igUsername, expiresAt: account.tokenExpiresAt, validatedAt: account.validatedAt,
      problem: demo ? null
        : !matchingInstallation(account) ? 'mismatch' as const
          : account.tokenExpiresAt && account.tokenExpiresAt.getTime() <= Date.now() ? 'expired' as const
            : !within(account.validatedAt, 90) ? 'unconfirmed' as const : null
    }));
  // Esperar só é saudável se der para entrar no painel, conectar a conta e conferir a assinatura dos avisos.
  const ready = waiting ? !!process.env.META_APP_SECRET && await installation() !== null && await db.$count(users) > 0 : list.length > 0;
  const worker = { at, ok: within(at, 10) };
  const queue = { stuck: work.stuck, ok: work.stuck === 0 };
  const sending = { failures: work.failures, ok: work.failures < 3 };
  return {
    worker, queue, sending, waiting, ready, accounts: list,
    ok: worker.ok && queue.ok && sending.ok && (demo || connectedMode()) && ready && list.every(account => !account.problem)
  };
}

/** Fica fora de `readHealth`, que atende uma rota pública e não pode varrer os eventos. */
export const recoveredToday = () => db.$count(events, and(gt(events.receivedAt, sql`now() - interval '24 hours'`), sql`${events.rawPayload} ? 'recovered'`));

export const recentFailures = () => db.select({
  id: events.id, at: events.processedAt, detail: events.statusDetail, account: accounts.igUsername
}).from(events).innerJoin(accounts, eq(accounts.id, events.accountId))
  .where(and(inArray(events.status, ['matched_failed', 'rate_limited']), gt(events.receivedAt, sql`now() - interval '7 days'`)))
  .orderBy(desc(events.receivedAt)).limit(10);
