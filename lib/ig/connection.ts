import { connectedMode } from '@/lib/test-visitors';
import { graphBase, instagramLogin, LoginConfigError } from './login';
import { z } from 'zod';

const owner = z.object({user_id: z.string().regex(/^\d+$/), username: z.string().min(1).max(64)});
const assigned = z.object({
  data: z.tuple([z.object({ id: z.string().regex(/^[1-9][0-9]{0,31}$/), username: owner.shape.username })]),
  paging: z.object({ next: z.never().optional(), previous: z.never().optional() }).optional(),
  error: z.never().optional()
});

export async function graphRequest(path: string, token: string, method: 'GET' | 'POST' = 'GET') {
  if (!connectedMode()) throw new Error('Conexão desativada');
  const base = graphBase() + '/';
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
  let account: z.infer<typeof owner>;
  if (instagramLogin() === 'unified') {
    // /me é o usuário do sistema. Nunca escolha a primeira de várias contas.
    const result = assigned.safeParse(await graphRequest('me/assigned_instagram_accounts?fields=id,username', token.trim()));
    if (!result.success) throw new LoginConfigError('Autorize uma única conta profissional no login unificado.');
    const [{ id, username }] = result.data.data;
    account = { user_id: id, username };
  } else {
    account = z.union([owner, z.object({data: z.tuple([owner])}).transform(r => r.data[0])])
      .parse(await graphRequest('me?fields=user_id,username', token.trim()));
  }
  if (expected && account.user_id !== expected) throw new Error('O token pertence a outra conta.');
  return account;
}

export async function subscribeAccount(id: string, token: string, comments = process.env.MANOCHAT_MODE !== 'test') {
  if (!/^\d+$/.test(id)) throw new Error('Conta inválida');
  const fields = comments ? 'comments,messages' : 'messages';
  const result = await graphRequest(id + '/subscribed_apps?subscribed_fields=' + fields, token, 'POST');
  z.object({ success: z.literal(true) }).parse(result);
}

export class RefreshConfigError extends Error {}

export function tokenRefreshEnabled() {
  if (instagramLogin() === 'unified' || process.env.MANOCHAT_MODE !== 'live') return false;
  const mode = process.env.MANOCHAT_TOKEN_REFRESH || 'manual';
  if (mode !== 'manual' && mode !== 'auto') {
    throw new RefreshConfigError('MANOCHAT_TOKEN_REFRESH deve ser auto ou manual.');
  }
  return mode === 'auto';
}

const renewal = z.object({
  access_token: z.string().min(1).max(4096).regex(/^[\x21-\x7e]+$/),
  token_type: z.string().regex(/^bearer$/i),
  expires_in: z.number().int().gt(86400).max(60 * 86400),
  error: z.never().optional()
});

export async function refreshAccessToken(token: string) {
  if (!tokenRefreshEnabled()) throw new Error('Renovação desativada');
  // A Meta exige o token na consulta deste endpoint sem versão. Nunca propague URL ou erro original.
  try {
    const url = new URL('https://graph.instagram.com/refresh_access_token');
    url.searchParams.set('grant_type', 'ig_refresh_token');
    url.searchParams.set('access_token', token);
    const response = await fetch(url, {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000), cache: 'no-store'
    });
    if (response.ok) return renewal.parse(await response.json());
  } catch {
    // Erros do transporte e da resposta podem conter credenciais.
  }
  throw new Error('A Meta não confirmou a renovação.');
}
