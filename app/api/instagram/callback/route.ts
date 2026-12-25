import { NextResponse, type NextRequest } from 'next/server';
import { getServerSession } from 'next-auth';
import { eq } from 'drizzle-orm';
import { authOptions } from '@/lib/auth';
import { accounts, db } from '@/lib/db';
import { identifyAll } from '@/lib/ig/connection';
import { connectOwners } from '@/lib/ig/connect';
import { CALLBACK_PATH, exchangeCode, LOGIN_COOKIE, loginId, panelUrl, readLogin } from '@/lib/ig/oauth';
import { instagramLogin } from '@/lib/ig/login';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const id = loginId();
  if (!id) return new NextResponse(null, { status: 404 });
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return NextResponse.redirect(panelUrl('/login'));

  const params = req.nextUrl.searchParams;
  const login = readLogin(req.cookies.get(LOGIN_COOKIE)?.value, params.get('state'), session.user.email);
  if (!login) return leave('/settings/connect', { login: 'expired' });
  const { accountId } = login;
  const stop = (reason: string) => accountId ? leave('/settings', { account: accountId, connection: reason }) : leave('/settings/connect', { login: reason });
  if (params.has('error')) return stop('cancelled');

  const code = params.get('code') ?? '';
  try {
    const [base] = await db.select({ appId: accounts.metaAppId }).from(accounts).where(eq(accounts.igLogin, instagramLogin())).limit(1);
    if (!base || !code || code.length > 4096) return stop('failed');
    const { token, expiresAt } = await exchangeCode(code, id, base.appId);
    const done = await connectOwners(await identifyAll(token), token, expiresAt, accountId);
    if (!done) return stop('other');
    const [account] = [...done.unsubscribed, ...done.added, ...done.renewed, ...done.inactive];
    if (!account) return stop('failed');
    return leave('/settings', {
      account, connection: done.added.length ? 'new' : done.renewed.length ? 'ok' : 'inactive',
      ...(done.unsubscribed.length && { subscription: 'failed' })
    });
  } catch {
    // O erro pode trazer o código, o segredo do app ou o token.
    logger.warn('O login do Instagram não foi concluído');
    return stop('failed');
  }
}

function leave(path: string, query: Record<string, string>) {
  const url = panelUrl(path);
  url.search = new URLSearchParams(query).toString();
  const response = NextResponse.redirect(url);
  // O pedido vale uma vez, inclusive quando falha.
  response.cookies.set(LOGIN_COOKIE, '', { path: CALLBACK_PATH, maxAge: 0 });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
