import { NextResponse, type NextRequest } from 'next/server';
import { openLink } from '@/lib/links';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

// Aplicativos de mensagem abrem o link sozinhos para montar a prévia. CUBOT é uma marca de celular.
const PREVIEW = /(?<!cu)bot|crawl|spider|preview|externalhit|externalagent|externalfetcher|^whatsapp/i;

type Context = { params: Promise<{ token: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  return go((await params).token, !PREVIEW.test(req.headers.get('user-agent') ?? ''));
}

export async function HEAD(_req: NextRequest, { params }: Context) {
  return go((await params).token, false);
}

async function go(token: string, count: boolean) {
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' };
  const say = (text: string, status: number) => new NextResponse(text, { status, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } });
  let url: string | null;
  try {
    url = await openLink(token, count);
  } catch {
    // O erro do banco cita o código do link, que identifica a mensagem.
    logger.error('Falha ao abrir um link enviado');
    return say('Não foi possível abrir o link agora. Tente outra vez.', 503);
  }
  if (!url) return say('Este link não está mais disponível.', 404);
  return new NextResponse(null, { status: 302, headers: { ...headers, Location: url } });
}
