import PgBoss from 'pg-boss';

let boss: PgBoss | null = null;

export const QUEUE_PROCESS_EVENT = 'process-event';
export const QUEUE_SYNC_MEDIA = 'sync-media';

export async function getBoss(): Promise<PgBoss> {
  if (boss) return boss;
  boss = new PgBoss({
    connectionString: process.env.DATABASE_URL!,
    schema: 'pgboss',
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    expireInSeconds: 60
  });
  await boss.start();
  await boss.createQueue(QUEUE_PROCESS_EVENT);
  await boss.createQueue(QUEUE_SYNC_MEDIA);
  return boss;
}
