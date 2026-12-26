import 'dotenv/config';
import { getBoss, QUEUE_PROCESS_EVENT, QUEUE_SECOND_MESSAGE, QUEUE_SYNC_MEDIA } from '@/lib/queue/boss';
import { accounts, db, events } from '@/lib/db';
import { eq, lt, and, sql } from 'drizzle-orm';
import { processEvent } from './handlers/process-event';
import { sendSecondMessage } from './handlers/second-message';
import { LoginConfigError } from '@/lib/ig/login';
import { tokenRefreshEnabled, RefreshConfigError } from '@/lib/ig/connection';
import { renewTokenIfDue, syncMedia, validateAccounts } from '@/lib/ig/maintenance';
import { bindNextPosts, recoverComments, recoveryEnabled } from '@/lib/ig/recover';
import { prune, readRetention, RetentionConfigError } from './retention';
import { logger } from '@/lib/logger';

const RECONCILE_INTERVAL_MS = 60_000;
const HEARTBEAT_INTERVAL_MS = 300_000;

/** Repete a tarefa, contando o intervalo a partir do fim da anterior. */
function repeat(interval: number, warning: string, task: () => Promise<unknown>) {
  void task().catch(() => logger.warn(warning)).finally(() => setTimeout(() => repeat(interval, warning, task), interval));
}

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
  if (!['live','demo','test'].includes(process.env.MANOCHAT_MODE ?? '')) throw new Error('Modo inválido');
  const policy = readRetention(process.env);
  tokenRefreshEnabled();
  recoveryEnabled();
  logger.info({ retention: policy }, 'Prazos de retenção em dias, null indica limpeza desativada');
  const boss = await getBoss();
  await boss.work(QUEUE_PROCESS_EVENT, { batchSize: 4 }, async jobs => {
    for (const job of jobs) {
      const { eventId } = job.data as { eventId: string };
      logger.info({ eventId, jobId: job.id }, 'processing event');
      await processEvent(eventId);
    }
  });
  await boss.work(QUEUE_SECOND_MESSAGE, { batchSize: 10 }, async jobs => {
    for (const job of jobs) await sendSecondMessage((job.data as { eventId: string }).eventId);
  });
  if (process.env.MANOCHAT_MODE === 'live') {
    await boss.work(QUEUE_SYNC_MEDIA, async jobs => {
      for (const job of jobs) await syncMedia((job.data as { accountId: string }).accountId);
    });
  }
  logger.info('worker started, listening for jobs');

  await reconcilePending();
  setInterval(reconcilePending, RECONCILE_INTERVAL_MS);

  await db.execute(sql`
    create table if not exists ops_heartbeat (
      name text primary key,
      at timestamptz not null default now())`);
  await heartbeat();
  const clean = () => prune(policy).catch(() => logger.warn('Falha ao aplicar retenção'));
  void clean();
  setInterval(clean, 86400000);
  if (process.env.MANOCHAT_MODE !== 'demo') {
    // Antes da primeira conta não há o que conferir na Meta.
    const connected = () => db.$count(accounts).catch(() => 1);
    const refresh = async () => {
      if (!await connected()) return;
      try {
        if (await renewTokenIfDue()) logger.info('Acesso ao Instagram renovado');
      } catch {
        logger.warn('Falha ao renovar o acesso ao Instagram. Confira o token em Configurações.');
      }
      await syncMedia().catch(() => logger.warn('Confira as permissões de mídia e o token no Instagram'));
    };
    const validate = async () => {
      if (await connected()) await validateAccounts().catch(() => logger.warn('Confira em Configurações a conexão de cada conta com o Instagram'));
    };
    if (process.env.MANOCHAT_MODE === 'test') {
      void validate();
    } else {
      void refresh();
      setInterval(refresh, 6 * 3600000);
      repeat(60_000, 'Falha ao procurar a próxima publicação', bindNextPosts);
      repeat(600_000, 'Falha ao procurar comentários sem aviso da Meta', async () => {
        const count = await recoverComments();
        if (count) logger.info({ count }, 'Comentários encontrados sem aviso da Meta');
      });
    }
    setInterval(validate, 3600000);
  }
  setInterval(heartbeat, HEARTBEAT_INTERVAL_MS);

  process.on('SIGTERM', async () => { logger.info('SIGTERM received, shutting down'); await boss.stop(); process.exit(0); });
}

main().catch(err => {
  if (err instanceof RetentionConfigError || err instanceof RefreshConfigError || err instanceof LoginConfigError) logger.fatal(err.message);
  else logger.fatal({ err }, 'worker crashed');
  process.exit(1);
});
