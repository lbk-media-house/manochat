import { logger } from '@/lib/logger';
import { accountNode, graphBase } from '@/lib/ig/login';

export class MetaError extends Error {
  constructor(public code: number, public type: string, message: string, public httpStatus: number) {
    super(message);
  }
  isTokenInvalid() { return this.code === 190; }
  // 80002 é o limite do Instagram e 80006 o do Messenger.
  isRateLimit() { return [4, 17, 32, 613, 80002, 80006].includes(this.code); }
}

async function callGraph(target: string | { senderId: string }, init: RequestInit, accessToken: string): Promise<any> {
  if (process.env.MANOCHAT_MODE === 'demo') return { id: crypto.randomUUID() };
  if (process.env.MANOCHAT_MODE !== 'live' && !(process.env.MANOCHAT_MODE === 'test' && typeof target !== 'string')) {
    throw new Error('Operação desativada neste modo');
  }
  const resource = typeof target === 'string' ? target : '/' + accountNode(target.senderId) + '/messages';
  const url = graphBase() + resource;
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

async function sendMessage(recipient: { id: string } | { comment_id: string }, text: string, accessToken: string, senderId: string) {
  const json = await callGraph({ senderId }, {
    method: 'POST',
    body: JSON.stringify({ recipient, message: { text } })
  }, accessToken);
  const messageId = json.message_id ?? json.id;
  if (typeof messageId !== 'string' || !messageId.trim()) throw new Error('A Meta não confirmou o envio da mensagem.');
  return { messageId };
}

export function sendDmToCommenter(commentId: string, text: string, accessToken: string, senderId: string) {
  return sendMessage({ comment_id: commentId }, text, accessToken, senderId);
}

export function sendDmToUser(igUserId: string, text: string, accessToken: string, senderId: string) {
  return sendMessage({ id: igUserId }, text, accessToken, senderId);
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
