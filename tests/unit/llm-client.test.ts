import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ask } from '@/lib/llm/client';

const originalFetch = globalThis.fetch;

function mockFetch(impl: (url: string, init: RequestInit) => Promise<Response> | Response) {
  globalThis.fetch = vi.fn(impl as any) as any;
}

function okResponse(content: string): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200, headers: { 'content-type': 'application/json' }
  });
}

beforeEach(() => {
  vi.stubEnv('MANOCHAT_MODE','live');
  process.env.LLM_BASE_URL = 'https://llm.example.org';
  process.env.LLM_API_KEY = 'test-key';
  process.env.LLM_MODEL = 'test-model';
});

afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe('ask', () => {
  it('devolve o conteúdo da resposta', async () => {
    mockFetch(() => okResponse('PEDIDO'));
    expect(await ask({ system: 's', user: 'u', maxTokens: 8 })).toBe('PEDIDO');
  });

  it('monta a requisição no formato do LiteLLM', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit = {};
    mockFetch((url, init) => { capturedUrl = url; capturedInit = init; return okResponse('ok'); });

    await ask({ system: 'regras', user: 'texto', maxTokens: 8 });

    expect(capturedUrl).toBe('https://llm.example.org/v1/chat/completions');
    expect(capturedInit.method).toBe('POST');
    const headers = capturedInit.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer test-key');
    const body = JSON.parse(capturedInit.body as string);
    expect(body.model).toBe('test-model');
    expect(body.max_tokens).toBe(8);
    expect(body.messages).toEqual([
      { role: 'system', content: 'regras' },
      { role: 'user', content: 'texto' }
    ]);
  });

  it('devolve null quando a API responde erro HTTP', async () => {
    mockFetch(() => new Response('boom', { status: 500 }));
    expect(await ask({ system: 's', user: 'u', maxTokens: 8 })).toBeNull();
  });

  it('devolve null quando o fetch rejeita', async () => {
    mockFetch(() => Promise.reject(new Error('network down')));
    expect(await ask({ system: 's', user: 'u', maxTokens: 8 })).toBeNull();
  });

  it('devolve null quando a resposta não tem o formato esperado', async () => {
    mockFetch(() => new Response(JSON.stringify({ nope: true }), {
      status: 200, headers: { 'content-type': 'application/json' }
    }));
    expect(await ask({ system: 's', user: 'u', maxTokens: 8 })).toBeNull();
  });

  it('devolve null e não lança quando falta configuração', async () => {
    delete process.env.LLM_API_KEY;
    mockFetch(() => okResponse('nunca chega aqui'));
    expect(await ask({ system: 's', user: 'u', maxTokens: 8 })).toBeNull();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('aborta por timeout e devolve null', async () => {
    mockFetch((_url, init) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const promise = ask({ system: 's', user: 'u', maxTokens: 8 });
    expect(await promise).toBeNull();
  }, 10_000);
});
