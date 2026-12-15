import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setCommentHidden, MetaError } from '@/lib/meta/client';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv('MANOCHAT_MODE','live');
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function ok(body: unknown = { success: true }) {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

describe('setCommentHidden', () => {
  it('oculta com hide=true na query e Bearer no header', async () => {
    fetchMock.mockResolvedValue(ok());
    await setCommentHidden('1000004', true, 'TOKEN_X');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://graph.instagram.com/v27.0/1000004?hide=true');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer TOKEN_X');
  });

  it('reexibe com hide=false - mesmo endpoint, booleano trocado', async () => {
    fetchMock.mockResolvedValue(ok());
    await setCommentHidden('1000004', false, 'TOKEN_X');
    expect(fetchMock.mock.calls[0][0]).toBe('https://graph.instagram.com/v27.0/1000004?hide=false');
  });

  it('erro de permissão vira MetaError com o código da Meta', async () => {
    fetchMock.mockResolvedValue({
      ok: false, status: 403,
      json: async () => ({ error: { code: 200, type: 'OAuthException', message: 'Permissions error' } })
    } as unknown as Response);

    await expect(setCommentHidden('c1', true, 'TOKEN_X')).rejects.toMatchObject({ code: 200, httpStatus: 403 });
    await expect(setCommentHidden('c1', true, 'TOKEN_X')).rejects.toBeInstanceOf(MetaError);
  });

  it('token invalidado é reconhecido como tal', async () => {
    fetchMock.mockResolvedValue({
      ok: false, status: 401,
      json: async () => ({ error: { code: 190, type: 'OAuthException', message: 'invalid' } })
    } as unknown as Response);

    await expect(setCommentHidden('c1', true, 'T')).rejects.toSatisfy((e: unknown) => (e as MetaError).isTokenInvalid());
  });
});
