import 'dotenv/config';
import { getBoss, QUEUE_PROCESS_EVENT } from '@/lib/queue/boss';
import { db, events } from '@/lib/db';
import { eq, lt, and, sql } from 'drizzle-orm';
import { processEvent } from './handlers/process-event';
import { syncMedia, validateAccount } from '@/lib/ig/maintenance';
import { logger } from '@/lib/logger';

const RECONCILE_INTERVAL_MS = 60_000;
const HEARTBEAT_INTERVAL_MS = 300_000;

async function heartbeat() {
  try {
    await db.execute(sql`
      insert into ops_heartbeat (name, at) values ('worker', now())
      on conflict (name) do update set at = now()`);
  } catch (err) {
    logger.warn({ err }, 'heartbeat: failed to write');
  }
}

async function reconcilePending() {
  try {
    const boss = await getBoss();
    const stale = new Date(Date.now() - 30_000);
    const rows = await db.select({ id: events.id })
      .from(events)
      .where(and(eq(events.status, 'pending'), lt(events.receivedAt, stale)))
      .limit(100);
    if (rows.length === 0) return;
    logger.info({ count: rows.length }, 'reconciler: re-enqueueing stale pending events');
    for (const row of rows) {
      await boss.send(QUEUE_PROCESS_EVENT, { eventId: row.id });
    }
  } catch (err) {
    logger.warn({ err }, 'reconciler: failed to re-enqueue');
  }
}

async function main() {
  if (!['live','demo'].includes(process.env.MANOCHAT_MODE ?? '')) throw new Error('Modo inválido');
  const boss = await getBoss();
  await boss.work(QUEUE_PROCESS_EVENT, { batchSize: 4 }, async jobs => {
    for (const job of jobs) {
      const { eventId, force } = job.data as { eventId: string; force?: boolean };
      logger.info({ eventId, jobId: job.id, force: Boolean(force) }, 'processing event');
      await processEvent(eventId, { force: Boolean(force) });
    }
  });
  logger.info('worker started, listening for jobs');

  await reconcilePending();
  setInterval(reconcilePending, RECONCILE_INTERVAL_MS);

  await db.execute(sql`
    create table if not exists ops_heartbeat (
      name text primary key,
      at timestamptz not null default now())`);
  await heartbeat();
  const prune = async () => {
    try {
      await db.transaction(async tx => {
        await tx.execute(sql`delete from events where received_at < now() - interval '30 days' and status <> 'pending'`);
        await tx.execute(sql`delete from auth_attempts where attempted_at < now() - interval '7 days'`);
        await tx.execute(sql`delete from moderation_actions where created_at < now() - interval '30 days'`);
        await tx.execute(sql`delete from dedup_sends where sent_at < now() - interval '30 days'`);
        await tx.execute(sql`delete from totp_setup_pending where expires_at < now()`);
      });
    } catch { logger.warn('Falha ao aplicar retenção'); }
  };
  void prune();
  setInterval(prune, 86400000);
  if (process.env.MANOCHAT_MODE === 'live') {
    const refresh = () => syncMedia().catch(() => logger.warn('Confira as permissões de mídia e o token no Instagram'));
    const validate = () => validateAccount().catch(() => logger.warn('Confira a conexão com o Instagram'));
    void refresh();
    setInterval(refresh, 6 * 3600000);
    setInterval(validate, 3600000);
  }
  setInterval(heartbeat, HEARTBEAT_INTERVAL_MS);

  process.on('SIGTERM', async () => { logger.info('SIGTERM received, shutting down'); await boss.stop(); process.exit(0); });
}

main().catch(err => { logger.fatal({ err }, 'worker crashed'); process.exit(1); });
