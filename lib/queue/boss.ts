import PgBoss from 'pg-boss';

let boss: PgBoss | null = null;

export const QUEUE_PROCESS_EVENT = 'process-event';
export const QUEUE_SYNC_MEDIA = 'sync-media';
export const QUEUE_SECOND_MESSAGE = 'second-message';

export async function getBoss(): Promise<PgBoss> {
  if (boss) return boss;
  boss = new PgBoss({
    connectionString: process.env.DATABASE_URL!,
    schema: 'pgboss',
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    // Precisa cobrir um lote inteiro com a Meta lenta. Ao vencer, o evento volta à fila com o primeiro envio ainda em curso.
    expireInSeconds: 600
  });
  await boss.start();
  await boss.createQueue(QUEUE_PROCESS_EVENT);
  await boss.createQueue(QUEUE_SYNC_MEDIA);
  await boss.createQueue(QUEUE_SECOND_MESSAGE);
  return boss;
}
