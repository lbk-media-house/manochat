import { describe, it, expect, vi } from 'vitest';
import { accounts, db } from '@/lib/db';
import { sql } from 'drizzle-orm';
import { GET } from '@/app/api/health/route';
import { APP_VERSION } from '@/lib/version';

describe('GET /api/health', () => {
  it('informa falha após o vencimento mesmo com uma validação recente', async () => {
    vi.stubEnv('MANOCHAT_MODE', 'live');
    try {
      await db.delete(accounts);
      await db.execute(sql`create table if not exists ops_heartbeat (name text primary key, at timestamptz not null)`);
      await db.execute(sql`insert into ops_heartbeat values ('worker', now()), ('instagram', now())
        on conflict (name) do update set at = now()`);
      await db.insert(accounts).values({
        igUserId: '101', igUsername: 'demo', igAccessToken: '', metaAppId: '102', webhookVerifyToken: ''
      });
      expect((await GET()).status).toBe(200);
      await db.update(accounts).set({ tokenExpiresAt: new Date(0) });
      const response = await GET();
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ ok: false, version: APP_VERSION });
    } finally {
      vi.unstubAllEnvs();
      await db.delete(accounts);
      await db.execute(sql`delete from ops_heartbeat where name in ('worker','instagram')`);
    }
  });

  it('expõe a versão do produto', async () => {
    const body = await (await GET()).json();
    expect(body.version).toBe(APP_VERSION);
  });
});
