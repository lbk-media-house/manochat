import { logger } from '@/lib/logger';

export const LLM_TIMEOUT_MS = 5_000;

export interface AskParams {
  system: string;
  user: string;
  maxTokens: number;
}

export async function ask({ system, user, maxTokens }: AskParams): Promise<string | null> {
  if (process.env.MANOCHAT_MODE !== 'live') return null;
  const baseUrl = process.env.LLM_BASE_URL;
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL;

  if (!baseUrl?.startsWith('https://') || !apiKey || !model) return null;
  if (!system.trim() || Buffer.byteLength(system, 'utf8') > 16 * 1024) {
    logger.warn('Confira o conteúdo e o tamanho das instruções da IA');
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

  try {
    const res = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST', redirect: 'error',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user }
        ]
      })
    });

    if (!res.ok) {
      logger.warn({ status: res.status }, 'LLM respondeu erro');
      return null;
    }

    const body = await res.json() as {
      error?: unknown;
      choices?: { finish_reason?: unknown; message?: { content?: unknown; refusal?: unknown } }[];
    };
    if (body?.error != null || !Array.isArray(body?.choices) || body.choices.length !== 1) return null;
    const [choice] = body.choices;
    if (!choice?.message || choice.message.refusal != null) return null;
    if (choice.finish_reason !== undefined && choice.finish_reason !== 'stop') return null;
    const content = choice.message.content;
    return typeof content === 'string' ? content : null;
  } catch {
    logger.warn('LLM falhou');
    return null;
  } finally {
    clearTimeout(timer);
  }
}
