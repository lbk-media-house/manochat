import { z } from 'zod';
import { refuseReader } from '@/lib/api/read-keys';
import { failureCode, NotFound, reads } from '@/lib/api/read';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const reply = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(req: Request, { params }: { params: Promise<{ resource: string }> }) {
  const refusal = await refuseReader(req);
  if (refusal) return refusal;
  const { resource } = await params;
  const read = reads.find(item => item.resource === resource);
  if (!read) return reply(404, { error: 'unknown_resource' });
  try {
    return reply(200, await read.run(Object.fromEntries(new URL(req.url).searchParams)));
  } catch (error) {
    if (error instanceof z.ZodError) return reply(400, { error: 'invalid_query', issues: error.issues });
    if (error instanceof NotFound) return reply(404, { error: error.message });
    logger.error({ resource, code: failureCode(error) }, 'Falha na API de leitura');
    return reply(500, { error: 'internal_error' });
  }
}
