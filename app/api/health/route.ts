import { readHealth } from '@/lib/health';
import { APP_VERSION } from '@/lib/version';

export const dynamic = 'force-dynamic';
export async function GET() {
  // Um banco fora do ar ou ainda não inicializado também é uma falha.
  const ok = await readHealth().then(health => health.ok, () => false);
  return Response.json({ok,version: APP_VERSION}, {status:ok ? 200 : 503});
}
