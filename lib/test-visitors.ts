import { createHash } from 'node:crypto';
import { instagramLogin } from '@/lib/ig/login';
import type { Account, Event } from '@/lib/db';

export const visitorId = /^[1-9][0-9]{0,31}$/;
export const inviteFormat = /^mc[0-9a-f]{32}$/;
export const inviteHash = (code: string) => createHash('sha256').update(code).digest('hex');

export function connectedMode() {
  return process.env.MANOCHAT_MODE === 'live' || process.env.MANOCHAT_MODE === 'test';
}

export function matchingInstallation(account: Pick<Account, 'testVisitorIds' | 'igLogin'>) {
  return account.igLogin === instagramLogin() && (process.env.MANOCHAT_MODE === 'test') === (account.testVisitorIds !== null);
}

type Incoming = Pick<Event, 'eventType' | 'metaObjectId' | 'fromIgUserId'>;

export function validVisitor(account: Account, event: Incoming) {
  if (!visitorId.test(event.fromIgUserId) || event.fromIgUserId === account.igUserId) return false;
  return event.eventType === 'comment' ||
    (['dm', 'mention', 'story_reply'].includes(event.eventType) && event.metaObjectId === account.igUserId);
}

export function mayProcess(account: Account, event: Event) {
  if (!matchingInstallation(account)) return false;
  if (account.testVisitorIds === null) return event.testRevision === null;
  return account.testReplies && event.testRevision === account.testRevision &&
    validVisitor(account, event) && account.testVisitorIds.includes(event.fromIgUserId) &&
    !!event.metaEventId && !inviteFormat.test(event.rawText ?? '');
}
