import { logger } from '@/lib/logger';

import { GRAPH_BASE as BASE } from '@/lib/ig/connection';

export class MetaError extends Error {
  constructor(public code: number, public type: string, message: string, public httpStatus: number) {
    super(message);
  }
  isTokenInvalid() { return this.code === 190; }
  isRateLimit() { return this.code === 4 || this.code === 17 || this.code === 32 || this.code === 613; }
}

async function callGraph(path: string, init: RequestInit, accessToken: string): Promise<any> {
  if (process.env.MANOCHAT_MODE === 'demo') return { id: crypto.randomUUID() };
  if (process.env.MANOCHAT_MODE !== 'live' && !(process.env.MANOCHAT_MODE === 'test' && path === '/me/messages')) {
    throw new Error('Operação desativada neste modo');
  }
  const url = `${BASE}${path}`;
  const res = await fetch(url, {
    ...init, redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, ...(init.headers ?? {}) }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const err = json.error ?? {};
    logger.warn({ status: res.status }, 'Graph API error');
    throw new MetaError(err.code ?? 0, err.type ?? 'Unknown', `HTTP ${res.status}`, res.status);
  }
  return json;
}

export async function sendDmToCommenter(commentId: string, text: string, accessToken: string): Promise<{ messageId: string }> {
  const json = await callGraph('/me/messages', {
    method: 'POST',
    body: JSON.stringify({ recipient: { comment_id: commentId }, message: { text } })
  }, accessToken);
  return { messageId: json.message_id ?? json.id ?? '' };
}

export async function sendDmToUser(igUserId: string, text: string, accessToken: string): Promise<{ messageId: string }> {
  const json = await callGraph('/me/messages', {
    method: 'POST',
    body: JSON.stringify({ recipient: { id: igUserId }, message: { text } })
  }, accessToken);
  return { messageId: json.message_id ?? json.id ?? '' };
}

export async function postCommentOnMedia(mediaId: string, message: string, accessToken: string): Promise<{ commentId: string }> {
  const params = new URLSearchParams({ message });
  const json = await callGraph(`/${mediaId}/comments?${params}`, { method: 'POST' }, accessToken);
  return { commentId: json.id ?? '' };
}

export async function setCommentHidden(commentId: string, hidden: boolean, accessToken: string): Promise<void> {
  const params = new URLSearchParams({ hide: String(hidden) });
  await callGraph(`/${commentId}?${params}`, { method: 'POST' }, accessToken);
}
