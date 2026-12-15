import { NextRequest, NextResponse } from 'next/server';
import { db, accounts, events as eventsTable, accounts as accountsTable } from '@/lib/db';
import { eq } from 'drizzle-orm';
import { logger } from '@/lib/logger';
import { verifySignature } from '@/lib/meta/signature';
import { parseEvents } from '@/lib/meta/parser';
import { getBoss, QUEUE_PROCESS_EVENT } from '@/lib/queue/boss';

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  if (process.env.MANOCHAT_MODE === 'demo') return new NextResponse(null, { status: 404 });
  const mode = params.get('hub.mode');
  const token = params.get('hub.verify_token');
  const challenge = params.get('hub.challenge');

  if (mode !== 'subscribe' || !token || !challenge) {
    return new NextResponse('Bad request', { status: 400 });
  }

  const acc = await db.select().from(accounts).where(eq(accounts.webhookVerifyToken, token)).limit(1);
  if (!acc.length) {
    logger.warn('webhook verify failed');
    return new NextResponse('Forbidden', { status: 403 });
  }

  return new NextResponse(challenge, { status: 200, headers: { 'content-type': 'text/plain' } });
}

export async function POST(req: NextRequest) {
  if (process.env.MANOCHAT_MODE === 'demo') return new NextResponse(null, { status: 404 });
  if (Number(req.headers.get('content-length')) > 1048576) return new NextResponse(null, { status: 413 });
  const reader = req.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 1048576) {
        await reader.cancel();
        return new NextResponse(null, { status: 413 });
      }
      chunks.push(part.value);
    }
  }
  const body = Buffer.concat(chunks).toString('utf8');
  const sig = req.headers.get('x-hub-signature-256');
  const secret = process.env.META_APP_SECRET;
  if (!secret) {
    logger.error('META_APP_SECRET not set');
    return new NextResponse('Server misconfigured', { status: 500 });
  }
  if (!verifySignature(body, sig, secret)) {
    logger.warn('invalid webhook signature');
    return new NextResponse('Forbidden', { status: 403 });
  }

  let payload: any;
  try { payload = JSON.parse(body); } catch { return new NextResponse('Bad JSON', { status: 400 }); }

  const parsed = parseEvents(payload);
  if (!parsed.length) return new NextResponse('OK', { status: 200 });

  const accs = await db.select().from(accountsTable);
  const accByIgId = new Map(accs.map(a => [a.igUserId, a]));

  const boss = await getBoss();
  for (const p of parsed) {
    const acc = accByIgId.get(p.accountIgUserId);
    if (!p.metaEventId || !p.fromIgUserId) continue;
    if (!acc?.isActive) { logger.warn('event for unknown account'); continue; }
    try {
      const inserted = await db.insert(eventsTable).values({
        accountId: acc.id,
        eventType: p.eventType,
        metaEventId: p.metaEventId,
        metaObjectId: p.metaObjectId,
        fromIgUserId: p.fromIgUserId,
        fromUsername: p.fromUsername,
        rawText: p.rawText,
        status: 'pending',
        rawPayload: (p.rawPayload as { value?: {parent_id?: string} })?.value?.parent_id ? { value: { parent_id: true } } : {}
      }).onConflictDoNothing({ target: [eventsTable.accountId, eventsTable.metaEventId] }).returning();
      if (inserted.length) {
        await boss.send(QUEUE_PROCESS_EVENT, { eventId: inserted[0].id });
      }
    } catch (err) {
      logger.error('Falha ao registrar evento');
      return new NextResponse(null, {status:503});
    }
  }
  return new NextResponse('OK', { status: 200 });
}
