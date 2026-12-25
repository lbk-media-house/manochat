import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Account } from '@/lib/db';
import { z } from 'zod';
import { decrypt, encrypt } from '@/lib/crypto';
import { longLived } from './connection';
import { graphBase, instagramLogin } from './login';

export const LOGIN_COOKIE = 'instagram-login';
export const CALLBACK_PATH = '/api/instagram/callback';
export const LOGIN_SECONDS = 600;

const SCOPES = ['basic', 'manage_messages', 'manage_comments', 'manage_insights'].map(name => 'instagram_business_' + name).join(',');

/** ID público que abre o login. Sem ele, o painel aceita apenas o token colado. */
export function loginId() {
  if (process.env.MANOCHAT_MODE !== 'live' || !process.env.META_APP_SECRET) return null;
  const id = instagramLogin() === 'unified' ? process.env.META_LOGIN_CONFIG_ID : process.env.INSTAGRAM_APP_ID;
  return id && /^\d{1,32}$/.test(id) ? id : null;
}

export const panelUrl = (path: string) => new URL(path, process.env.NEXTAUTH_URL);

const pending = z.object({ state: z.string(), email: z.string(), account: z.object({ id: z.string().uuid(), access: z.string() }).nullable(), until: z.number() });

/** Marca do acesso guardado. Muda quando a conta é desconectada ou recebe outro token. */
export const accessMark = (account: Account) => createHash('sha256').update(account.igAccessToken).digest('base64url');

/** Prende o pedido ao navegador e à sessão de quem clicou. A cifra impede que um subdomínio forje o cookie. */
export function createLogin(email: string, origin: Account | null) {
  const state = randomBytes(32).toString('base64url');
  const account = origin && { id: origin.id, access: accessMark(origin) };
  return { state, cookie: encrypt(JSON.stringify({ state, email, account, until: Date.now() + LOGIN_SECONDS * 1000 })) };
}

export function readLogin(cookie: string | undefined, state: string | null, email: string) {
  try {
    const login = pending.parse(JSON.parse(decrypt(cookie ?? '')));
    const [expected, received] = [Buffer.from(login.state), Buffer.from(state ?? '')];
    const same = expected.length === received.length && timingSafeEqual(expected, received);
    return same && login.email === email && login.until > Date.now() ? login : null;
  } catch {
    return null;
  }
}

export function authorizationUrl(id: string, appId: string, state: string) {
  const unified = instagramLogin() === 'unified';
  const url = new URL(unified ? 'https://www.facebook.com/dialog/oauth' : 'https://www.instagram.com/oauth/authorize');
  url.search = new URLSearchParams({
    // No unificado, a configuração define as permissões. No direto, elas vão no pedido.
    ...(unified ? { client_id: appId, config_id: id, prompt: 'login' } : { client_id: id, scope: SCOPES, force_reauth: 'true' }),
    redirect_uri: panelUrl(CALLBACK_PATH).href, response_type: 'code', state
  }).toString();
  return url.href;
}

const access = longLived.pick({ access_token: true });
const granted = access.extend({ permissions: z.union([z.string(), z.array(z.string())]).optional() });
const direct = z.union([z.object({ data: z.tuple([granted]) }).transform(body => body.data[0]), granted]);
// Sem validade ou com zero, o token não vence.
const unifiedAccess = access.extend({ expires_in: z.union([z.literal(0), longLived.shape.expires_in]).optional() });

export class MissingPermission extends Error {}

/** Troca o código pelo token que será guardado. Nunca propague a URL ou o erro original, que contêm o segredo do app. */
export async function exchangeCode(code: string, id: string, appId: string) {
  const secret = process.env.META_APP_SECRET!;
  const redirect_uri = panelUrl(CALLBACK_PATH).href;
  try {
    let result: { access_token: string; expires_in?: number };
    if (instagramLogin() === 'unified') {
      result = unifiedAccess.parse(await request(graphBase() + '/oauth/access_token', { client_id: appId, client_secret: secret, redirect_uri, code }));
    } else {
      const body = new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'authorization_code', redirect_uri, code });
      const short = direct.parse(await request('https://api.instagram.com/oauth/access_token', {}, body));
      const permissions = short.permissions === undefined ? null : String(short.permissions).split(',');
      if (permissions && !['messages', 'comments'].every(name => permissions.includes('instagram_business_manage_' + name))) throw new MissingPermission();
      result = longLived.parse(await request('https://graph.instagram.com/access_token',
        { grant_type: 'ig_exchange_token', client_secret: secret, access_token: short.access_token }));
    }
    return { token: result.access_token, expiresAt: result.expires_in ? new Date(Date.now() + result.expires_in * 1000) : null };
  } catch (error) {
    if (error instanceof MissingPermission) throw error;
    throw new Error('A Meta não confirmou o login.');
  }
}

async function request(base: string, query: Record<string, string>, body?: URLSearchParams): Promise<unknown> {
  const url = new URL(base);
  url.search = new URLSearchParams(query).toString();
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET', body, redirect: 'error', signal: AbortSignal.timeout(15000), cache: 'no-store'
  });
  if (!response.ok) throw new Error('Resposta recusada');
  return response.json();
}
