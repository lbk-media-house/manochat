import { logger } from '@/lib/logger';
import { accountNode, graphBase } from '@/lib/ig/login';

export class MetaError extends Error {
  constructor(public code: number, public type: string, message: string, public httpStatus: number, public buttonsRefused = false) {
    super(message);
  }
  isTokenInvalid() { return this.code === 190; }
  isRateLimit() { return this.code === 4 || this.code === 17 || this.code === 32 || this.code === 613; }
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
    // O texto da Meta pode citar a pessoa ou o conteúdo. Guarde só a conclusão.
    throw new MetaError(err.code ?? 0, err.type ?? 'Unknown', `HTTP ${res.status}`, res.status, err.code === 100 && /template|button/i.test(String(err.message)));
  }
  return json;
}

type Button = { title: string; url: string } | { title: string; payload: string };

async function sendMessage(recipient: { id: string } | { comment_id: string }, text: string, accessToken: string, senderId: string, buttons: Button[] = []) {
  const send = (message: object) => callGraph({ senderId }, { method: 'POST', body: JSON.stringify({ recipient, message }) }, accessToken);
  const template = { attachment: { type: 'template', payload: { template_type: 'button', text, buttons: buttons.map(button => ({ type: 'url' in button ? 'web_url' : 'postback', ...button })) } } };
  const json = await (buttons.length ? send(template) : send({ text })).catch(error => {
    // Só uma recusa do modelo garante que nada chegou. Repetir após outro erro pode duplicar a mensagem.
    const lines = buttons.flatMap(button => 'url' in button ? button.title + ': ' + button.url : []);
    if (!lines.length || !(error instanceof MetaError) || !error.buttonsRefused) throw error;
    return send({ text: text + '\n\n' + lines.join('\n') });
  });
  const messageId = json.message_id ?? json.id;
  if (typeof messageId !== 'string' || !messageId.trim()) throw new Error('A Meta não confirmou o envio da mensagem.');
  return { messageId };
}

export function sendDmToCommenter(commentId: string, text: string, accessToken: string, senderId: string, buttons?: Button[]) {
  return sendMessage({ comment_id: commentId }, text, accessToken, senderId, buttons);
}

export function sendDmToUser(igUserId: string, text: string, accessToken: string, senderId: string, buttons?: Button[]) {
  return sendMessage({ id: igUserId }, text, accessToken, senderId, buttons);
}

/** O evento de mensagem traz só o ID de quem escreveu. Sem o nome, o envio segue. */
export async function findUsername(igUserId: string, accessToken: string): Promise<string | null> {
  const profile = await callGraph(`/${igUserId}?fields=username`, {}, accessToken).catch(() => null);
  return typeof profile?.username === 'string' ? profile.username : null;
}

/** null quando a Meta não informa, o que inclui quem ainda não interagiu com a conta. */
export async function followsAccount(igUserId: string, accessToken: string): Promise<boolean | null> {
  const profile = await callGraph(`/${igUserId}?fields=is_user_follow_business`, {}, accessToken).catch(() => null);
  return typeof profile?.is_user_follow_business === 'boolean' ? profile.is_user_follow_business : null;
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
