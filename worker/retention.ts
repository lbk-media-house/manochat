import { sql } from 'drizzle-orm';
import { db } from '@/lib/db';

export class RetentionConfigError extends Error {}

export function readRetention(env: Record<string, string | undefined>) {
  function days(name: string) {
    const value = env[name];
    if (value === undefined || value === '') return null;
    if (!/^[1-9][0-9]{0,4}$/.test(value) || Number(value) > 36500) {
      throw new RetentionConfigError(`${name} deve ficar vazio ou conter de 1 a 36500 dias`);
    }
    return Number(value);
  }

  return {
    events: days('MANOCHAT_RETENTION_EVENTS_DAYS'),
    moderation: days('MANOCHAT_RETENTION_MODERATION_DAYS'),
    dedup: days('MANOCHAT_RETENTION_DEDUP_DAYS'),
    auth: days('MANOCHAT_RETENTION_AUTH_DAYS')
  };
}

export async function prune(policy: ReturnType<typeof readRetention>) {
  const cutoff = (days: number) => sql`now() - make_interval(days => ${days}::int)`;
  await db.transaction(async tx => {
    // Só estados finais conhecidos. Um pedido retido ainda pode ser liberado pelo painel.
    if (policy.events) {
      await tx.execute(sql`
        delete from events
        where status in ('matched_sent', 'matched_failed', 'rate_limited', 'no_match', 'self_ignored', 'moderated', 'deduped',
          'test_received', 'test_identified', 'test_blocked')
          and greatest(received_at, processed_at) < ${cutoff(policy.events)}`);
      // Endereços enviados continuam abrindo. Só saem os de mensagens que não foram entregues.
      await tx.execute(sql`delete from link_sends where sent_at is null
        and not exists (select 1 from events where events.id = link_sends.event_id)`);
    }
    if (policy.moderation) {
      await tx.execute(sql`delete from moderation_actions
        where greatest(created_at, hidden_at, undone_at) < ${cutoff(policy.moderation)}`);
    }
    if (policy.dedup) {
      await tx.execute(sql`delete from dedup_sends where sent_at < ${cutoff(policy.dedup)}`);
    }
    if (policy.auth) {
      await tx.execute(sql`delete from auth_attempts where attempted_at < ${cutoff(policy.auth)}`);
    }
    await tx.execute(sql`delete from totp_setup_pending where expires_at < now()`);
  });
}
