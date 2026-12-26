import { NextRequest, NextResponse } from 'next/server';
import { db, accounts, events as eventsTable, type Account } from '@/lib/db';
import { eq } from 'drizzle-orm';
import { logger } from '@/lib/logger';
import { installation } from '@/lib/ig/installation';
import { verifySignature } from '@/lib/meta/signature';
import { inviteFormat, inviteHash, matchingInstallation, validVisitor } from '@/lib/test-visitors';
import { parseEvents, type ParsedEvent } from '@/lib/meta/parser';
import { registerTap } from '@/lib/steps';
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

  // A Meta confere o endereço antes de existir uma conta conectada.
  if ((await installation())?.webhookVerifyToken !== token) {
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

  const receivedAt = Date.now();
  const parsed = parseEvents(payload);
  if (!parsed.length) return new NextResponse('OK', { status: 200 });

  try {
    const queued = await db.transaction(async tx => {
      // Serializa o uso do convite e a troca de lista somente na instalação de teste.
      const query = tx.select().from(accounts).where(eq(accounts.isActive, true));
      const rows = await (process.env.MANOCHAT_MODE === 'test' ? query.for('update') : query);
      const active = new Map(rows.filter(matchingInstallation).map(a => [a.igUserId, a]));
      const values = [];
      const jobs: string[] = [];
      for (const p of parsed) {
        const acc = active.get(p.accountIgUserId);
        if (!acc || !p.metaEventId || !p.fromIgUserId) continue;
        if (p.eventType === 'tap') {
          if (await registerTap(tx, { id: p.metaEventId, accountId: acc.id, fromIgUserId: p.fromIgUserId, step: p.step! })) jobs.push(p.metaEventId);
          continue;
        }
        const status = incomingStatus(acc, p, receivedAt);
        if (!status) continue;
        if (status === 'test_identified') {
          acc.testInviteHash = null;
          await tx.update(accounts).set({ testInviteHash: null, testInviteExpires: null }).where(eq(accounts.id, acc.id));
        }
        values.push({
          accountId: acc.id, eventType: p.eventType, metaEventId: p.metaEventId,
          metaObjectId: p.metaObjectId, fromIgUserId: p.fromIgUserId, fromUsername: p.fromUsername,
          rawText: status === 'test_identified' ? null : p.rawText,
          testRevision: acc.testVisitorIds === null ? null : acc.testRevision,
          status, processedAt: status === 'pending' ? null : new Date(),
          rawPayload: (p.rawPayload as { value?: {parent_id?: string} })?.value?.parent_id ? { value: { parent_id: true } } : {}
        });
      }
      for (let i = 0; i < values.length; i += 500) {
        const inserted = await tx.insert(eventsTable).values(values.slice(i, i + 500))
          .onConflictDoNothing({ target: [eventsTable.accountId, eventsTable.metaEventId] })
          .returning({ id: eventsTable.id, status: eventsTable.status });
        for (const row of inserted) if (row.status === 'pending') jobs.push(row.id);
      }
      return jobs;
    });
    if (queued.length) {
      const boss = await getBoss();
      for (const eventId of queued) await boss.send(QUEUE_PROCESS_EVENT, { eventId });
    }
  } catch {
    logger.error('Falha ao registrar evento');
    return new NextResponse(null, { status: 503 });
  }
  return new NextResponse('OK', { status: 200 });
}

function incomingStatus(acc: Account, event: ParsedEvent, receivedAt: number) {
  if (acc.testVisitorIds === null) return 'pending';
  if (event.isEcho || !validVisitor(acc, event)) return null;
  if (event.rawText && inviteFormat.test(event.rawText)) {
    return event.eventType === 'dm' && !acc.testReplies && acc.testInviteExpires &&
      acc.testInviteExpires.getTime() > Date.now() && inviteHash(event.rawText) === acc.testInviteHash
      ? 'test_identified' : null;
  }
  if (!acc.testVisitorIds.includes(event.fromIgUserId)) return null;
  // Um webhook descartado pode voltar depois da inclusão do ID ou após expirar o histórico.
  const time = event.notificationTime;
  if (!acc.testSince || !time || !Number.isSafeInteger(time)) return null;
  const notifiedAt = time < 10_000_000_000 ? time * 1000 : time;
  if (notifiedAt <= acc.testSince.getTime() || notifiedAt > receivedAt) return null;
  return acc.testReplies ? 'pending' : 'test_received';
}
