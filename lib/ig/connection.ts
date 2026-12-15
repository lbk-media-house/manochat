import { z } from 'zod';

const owner = z.object({user_id: z.string().regex(/^\d+$/), username: z.string().min(1).max(64)});
export const GRAPH_BASE = 'https://graph.instagram.com/v27.0';
const base = GRAPH_BASE + '/';

export async function graphRequest(path: string, token: string, method: 'GET' | 'POST' = 'GET') {
  if (process.env.MANOCHAT_MODE !== 'live') throw new Error('Conexão desativada');
  const url = new URL(path, base);
  if (url.origin !== new URL(base).origin || url.username || url.password) throw new Error('Origem de mídia inválida');
  url.searchParams.delete('access_token');
  const response = await fetch(url, {
    method, headers: { Authorization: 'Bearer ' + token },
    redirect: 'error', signal: AbortSignal.timeout(15000), cache: 'no-store'
  });
  if (!response.ok) throw new Error('A Meta não confirmou o acesso. Confira token e permissões.');
  return response.json() as Promise<unknown>;
}

export async function identify(token: string, expected?: string) {
  if (!token.trim() || token.length > 4096) throw new Error('Token inválido');
  const account = z.union([owner, z.object({data: z.tuple([owner])}).transform(r => r.data[0])]).parse(await graphRequest('me?fields=user_id,username', token.trim()));
  if (expected && account.user_id !== expected) throw new Error('O token pertence a outra conta.');
  return account;
}

export async function subscribeAccount(id: string, token: string) {
  if (!/^\d+$/.test(id)) throw new Error('Conta inválida');
  const result = await graphRequest(id + '/subscribed_apps?subscribed_fields=comments,messages', token, 'POST');
  z.object({ success: z.literal(true) }).parse(result);
}
