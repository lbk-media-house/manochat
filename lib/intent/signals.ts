import { db, dedupSends, events as eventsTable } from '@/lib/db';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import type { MatchableKeyword, MatchResult } from '@/lib/matching/match';
import { isCommonWord } from './lexicon';
import type { Channel, IntentSignals } from './types';

export async function hasReceivedLink(accountId: string, fromIgUserId: string, keywordId: string): Promise<boolean> {
  const [row] = await db.select({ id: dedupSends.id }).from(dedupSends).where(and(
    eq(dedupSends.accountId, accountId),
    eq(dedupSends.fromIgUserId, fromIgUserId),
    eq(dedupSends.keywordId, keywordId)
  )).limit(1);
  return Boolean(row);
}

export async function hasActiveHumanThread(accountId: string, fromIgUserId: string, windowHours: number, now: Date = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - windowHours * 3600_000);
  const [row] = await db.select({ id: eventsTable.id }).from(eventsTable).where(and(
    eq(eventsTable.accountId, accountId),
    eq(eventsTable.eventType, 'dm'),
    eq(eventsTable.status, 'self_ignored'),
    eq(eventsTable.metaObjectId, fromIgUserId),
    gt(eventsTable.receivedAt, since),
    lt(eventsTable.receivedAt, now),
    sql`not exists (
      select 1 from events auto
      where auto.meta_dm_message_id = ${eventsTable.metaEventId}
    )`
  )).limit(1);
  return Boolean(row);
}

export interface BuildSignalsParams<K extends MatchableKeyword> {
  accountId: string;
  fromIgUserId: string;
  eventType: string;
  match: MatchResult<K>;
  conversationWindowH: number;

  now?: Date;
}

function toChannel(eventType: string): Channel {
  if (eventType === 'comment' || eventType === 'dm' || eventType === 'story_reply' || eventType === 'mention') {
    return eventType;
  }
  return 'dm';
}

export async function buildSignals<K extends MatchableKeyword>(params: BuildSignalsParams<K>): Promise<IntentSignals> {
  const { accountId, fromIgUserId, eventType, match, conversationWindowH, now } = params;
  const channel = toChannel(eventType);

  const alreadyReceivedThisLink = await hasReceivedLink(accountId, fromIgUserId, match.keyword.id);

  const humanThreadActive = channel === 'comment'
    ? false
    : await hasActiveHumanThread(accountId, fromIgUserId, conversationWindowH, now);

  return {
    channel,
    kind: match.kind,
    distance: match.distance,
    matchedToken: match.matchedToken,
    candidate: match.candidate,
    coverage: match.coverage,
    tokenCount: match.tokenCount,
    matchedTokenIsCommonWord: isCommonWord(match.matchedToken),
    keywordIsCommonWord: isCommonWord(match.candidate),
    alreadyReceivedThisLink,
    humanThreadActive
  };
}
