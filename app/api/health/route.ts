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
      exists(select 1 from ops_heartbeat where name='instagram' and at>now()-interval '90 minutes') as validated,
      exists(select 1 from accounts where is_active and ig_user_id <> 'demo' and ig_login = ${instagramLogin()}
        and (test_visitor_ids is not null) = ${process.env.MANOCHAT_MODE === 'test'}
        and (token_expires_at is null or token_expires_at > now())) as connected,
      exists(select 1 from accounts where ig_user_id='demo') as demo,
      not exists(select 1 from events where status='pending' and received_at < now()-interval '15 minutes') as current_queue,
      (select count(*) from events where status='matched_failed' and processed_at > now()-interval '1 hour') < 3 as sending`);
    ok = Boolean(health.worker && health.current_queue && health.sending && (process.env.MANOCHAT_MODE === 'demo'
      ? health.demo : connectedMode() && health.connected && health.validated));
  } catch { /* Banco ainda não inicializado. */ }
  return Response.json({ok,version: APP_VERSION}, {status:ok ? 200 : 503});
}
