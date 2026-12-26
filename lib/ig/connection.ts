import { connectedMode } from '@/lib/test-visitors';
import { graphBase, instagramLogin, LoginConfigError } from './login';
import { z } from 'zod';

const owner = z.object({user_id: z.string().regex(/^\d+$/), username: z.string().min(1).max(64)});
export type Owner = z.infer<typeof owner>;
const assigned = z.object({
  data: z.array(z.object({ id: z.string().regex(/^[1-9][0-9]{0,31}$/), username: owner.shape.username })),
  paging: z.object({ next: z.string().optional(), previous: z.string().optional() }).optional(),
  error: z.never().optional()
});
const MAX_PAGES = 20;

export class GraphError extends Error {
  constructor(public code: number) { super('A Meta não confirmou o acesso. Confira token e permissões.'); }
}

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
  if (!response.ok) {
    // Só o código. A mensagem original pode reproduzir a credencial.
    const body = await response.json().catch(() => null) as { error?: { code?: unknown } } | null;
    throw new GraphError(Number(body?.error?.code) || 0);
  }
  return response.json() as Promise<unknown>;
}

// O login direto autoriza uma conta por token. No unificado, /me é o usuário do sistema e a lista pode ter várias.
export async function identifyAll(token: string): Promise<Owner[]> {
  if (!token.trim() || token.length > 4096) throw new Error('Token inválido');
  if (instagramLogin() !== 'unified') {
    return [z.union([owner, z.object({data: z.tuple([owner])}).transform(r => r.data[0])])
      .parse(await graphRequest('me?fields=user_id,username', token.trim()))];
  }
  const found = new Map<string, Owner>();
  let next: string | undefined = 'me/assigned_instagram_accounts?fields=id,username';
  for (let page = 0; next; page++) {
    if (page === MAX_PAGES) throw invalidList();
    const body: unknown = await graphRequest(next, token.trim());
    const result = assigned.safeParse(body);
    if (!result.success || (page === 0 && result.data.paging?.previous)) throw invalidList();
    for (const { id, username } of result.data.data) {
      if (found.has(id)) throw invalidList();
      found.set(id, { user_id: id, username });
    }
    next = result.data.paging?.next;
  }
  if (!found.size) throw invalidList();
  // A homologação não guarda uma credencial que alcança outras contas.
  if (process.env.MANOCHAT_MODE === 'test' && found.size > 1) throw severalAccounts();
  return [...found.values()];
}

const severalAccounts = () => new LoginConfigError('Autorize uma única conta profissional neste token.');
const invalidList = () => new LoginConfigError('A Meta não informou uma lista válida de contas profissionais para este token.');

export async function identify(token: string, expected?: string) {
  const found = await identifyAll(token);
  if (!expected) {
    // Nunca escolha a primeira de várias contas.
    if (found.length > 1) throw severalAccounts();
    return found[0];
  }
  const account = found.find(item => item.user_id === expected);
  if (!account) throw new Error('O token pertence a outra conta.');
  return account;
}

export async function subscribeAccount(id: string, token: string, comments = process.env.MANOCHAT_MODE !== 'test') {
  if (!/^\d+$/.test(id)) throw new Error('Conta inválida');
  const fields = comments ? 'comments,messages,messaging_postbacks' : 'messages';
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

/** Resposta da Meta ao emitir ou renovar um token de longa duração. */
export const longLived = z.object({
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
    if (response.ok) return longLived.parse(await response.json());
  } catch {
    // Erros do transporte e da resposta podem conter credenciais.
  }
  throw new Error('A Meta não confirmou a renovação.');
}
