import { and, desc, eq, sql } from 'drizzle-orm';
import { db, events } from '@/lib/db';

// ponytail: pausa fixa por conta. Leia estimated_time_to_regain_access da resposta se 15 minutos não servirem.
const recent = sql`now() - interval '15 minutes'`;

/** Momento da última recusa da Meta, se a conta ainda estiver em pausa. */
export async function pausedSince(accountId: string) {
  const [last] = await db.select({ at: events.processedAt }).from(events)
    .where(and(eq(events.accountId, accountId), eq(events.status, 'rate_limited'), sql`${events.processedAt} > ${recent}`))
    .orderBy(desc(events.processedAt)).limit(1);
  return last?.at ?? null;
}

/** Devolve à fila os pedidos das últimas 24 horas quando a pausa da conta termina. */
export async function resumeRateLimited() {
  const rows = await db.execute(sql`
    update events set status = 'pending', status_detail = null, processed_at = null
    where id in (
      select e.id from events e
      where e.status = 'rate_limited' and e.received_at > now() - interval '24 hours'
        and not exists (select 1 from events r
          where r.account_id = e.account_id and r.status = 'rate_limited' and r.processed_at > ${recent})
      order by e.received_at limit 100)
      and status = 'rate_limited'
    returning id`);
  return rows.length;
}
