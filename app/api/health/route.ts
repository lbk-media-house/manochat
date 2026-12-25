import { instagramLogin } from '@/lib/ig/login';
import { connectedMode } from '@/lib/test-visitors';
import { db } from '@/lib/db';
import { sql } from 'drizzle-orm';
import { APP_VERSION } from '@/lib/version';

export const dynamic = 'force-dynamic';
export async function GET() {
  let ok = false;
  try {
    const [health] = await db.execute(sql`select
      exists(select 1 from ops_heartbeat where name='worker' and at>now()-interval '10 minutes') as worker,
      (select coalesce(bool_and(ig_login = ${instagramLogin()}
        and (test_visitor_ids is not null) = ${process.env.MANOCHAT_MODE === 'test'}
        and (token_expires_at is null or token_expires_at > now())
        and coalesce(validated_at > now()-interval '90 minutes', false)), false)
        from accounts where is_active and ig_user_id <> 'demo') as connected,
      exists(select 1 from accounts where ig_user_id='demo') as demo,
      not exists(select 1 from events where status='pending' and received_at < now()-interval '15 minutes') as current_queue,
      (select count(*) from events e join accounts a on a.id = e.account_id and a.is_active
        where e.status='matched_failed' and e.processed_at > now()-interval '1 hour') < 3 as sending`);
    ok = Boolean(health.worker && health.current_queue && health.sending && (process.env.MANOCHAT_MODE === 'demo'
      ? health.demo : connectedMode() && health.connected));
  } catch { /* Banco ainda não inicializado. */ }
  return Response.json({ok,version: APP_VERSION}, {status:ok ? 200 : 503});
}
