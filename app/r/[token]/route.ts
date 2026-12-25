import { NextResponse, type NextRequest } from 'next/server';
import { openLink } from '@/lib/links';

export const dynamic = 'force-dynamic';

// Aplicativos de mensagem abrem o link sozinhos para montar a prévia.
const PREVIEW = /bot|crawl|spider|preview|externalhit|externalagent|externalfetcher|^whatsapp/i;

type Context = { params: Promise<{ token: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  return go((await params).token, !PREVIEW.test(req.headers.get('user-agent') ?? ''));
}

export async function HEAD(_req: NextRequest, { params }: Context) {
  return go((await params).token, false);
}

async function go(token: string, count: boolean) {
  const url = await openLink(token, count);
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' };
  if (!url) return new NextResponse('Este link não está mais disponível.', { status: 404, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } });
  return new NextResponse(null, { status: 302, headers: { ...headers, Location: url } });
}
