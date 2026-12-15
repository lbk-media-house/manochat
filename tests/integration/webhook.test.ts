import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { GET, POST } from '@/app/api/webhook/meta/route';
import { db, accounts, events } from '@/lib/db';
import { eq } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import payloadFixture from '../fixtures/comment_payload.json';

const SECRET = 'test_app_secret';
const verifier = crypto.randomBytes(32).toString('hex');
let accountId: string;

beforeAll(async () => {
  process.env.META_APP_SECRET = SECRET;
  process.env.MASTER_KEY = crypto.randomBytes(32).toString('hex');
  await db.delete(events);
  await db.delete(accounts);
  const [acc] = await db.insert(accounts).values({
    igUserId: '1000001',
    igUsername: 'conta_exemplo',
    igAccessToken: 'enc_placeholder',
    metaAppId: '1000002',
    webhookVerifyToken: verifier
  }).returning();
  accountId = acc.id;
});

afterAll(async () => { await db.delete(events); await db.delete(accounts); });

function makeReq(body: string) {
  const sig = 'sha256=' + crypto.createHmac('sha256', SECRET).update(body).digest('hex');
  return new NextRequest('http://localhost/api/webhook/meta', {
    method: 'POST', body, headers: { 'x-hub-signature-256': sig, 'content-type': 'application/json' }
  });
}

describe('POST /api/webhook/meta', () => {
  it('inserts event on valid signature', async () => {
    const res = await POST(makeReq(JSON.stringify(payloadFixture)));
    expect(res.status).toBe(200);
    const rows = await db.select().from(events).where(eq(events.accountId, accountId));
    expect(rows).toHaveLength(1);
    expect(rows[0].eventType).toBe('comment');
  });
  it('rejects invalid signature', async () => {
    const req = new NextRequest('http://localhost/api/webhook/meta', {
      method: 'POST', body: '{}', headers: { 'x-hub-signature-256': 'sha256=deadbeef' }
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });
  it('idempotent on duplicate meta_event_id', async () => {
    await POST(makeReq(JSON.stringify(payloadFixture)));
    await POST(makeReq(JSON.stringify(payloadFixture)));
    const rows = await db.select().from(events).where(eq(events.accountId, accountId));
    expect(rows).toHaveLength(1);
  });
});

describe('Verificação do webhook', () => {
  it('valida o desafio apenas com o verificador local', async () => {
    const url = new URL('http://localhost/api/webhook/meta');
    expect((await GET(new NextRequest(url))).status).toBe(400);
    url.search = new URLSearchParams({'hub.mode':'subscribe','hub.challenge':'123','hub.verify_token':'invalid'}).toString();
    expect((await GET(new NextRequest(url))).status).toBe(403);
    url.searchParams.set('hub.verify_token', verifier);
    const response = await GET(new NextRequest(url));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('123');
  });
  it('recusa JSON incompleto mesmo assinado',async()=>{
    expect((await POST(makeReq('{'))).status).toBe(400);
  });
  it('limita o corpo mesmo sem content-length',async()=>{
    expect((await POST(makeReq('x'.repeat(1048577)))).status).toBe(413);
  });
});
