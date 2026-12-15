import { describe, it, expect } from 'vitest';
import { GET } from '@/app/api/health/route';
import { APP_VERSION } from '@/lib/version';

describe('GET /api/health', () => {
  it('expõe a versão do produto', async () => {
    const body = await (await GET()).json();
    expect(body.version).toBe(APP_VERSION);
  });
});
