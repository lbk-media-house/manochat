import { expect, it } from 'vitest';
import { personalize } from '@/lib/dm-text';
import { dmMessage } from '@/lib/api/keyword-input';
import { extractUrl } from '@/lib/extract-url';
import nextConfig from '@/next.config.mjs';

it.each([
  ['Oi, {username}! Aqui está.', 'Oi, ana.exemplo! Aqui está.', 'Oi! Aqui está.'],
  ['@{username}, confira.', '@ana.exemplo, confira.', 'Confira.'],
  ['Oi!\n\n{username}, veja o guia.', 'Oi!\n\nana.exemplo, veja o guia.', 'Oi!\n\nVeja o guia.'],
  ['Pronto. {username}, é seu.', 'Pronto. ana.exemplo, é seu.', 'Pronto. É seu.'],
  ['Olá ({username}), tudo certo?', 'Olá (ana.exemplo), tudo certo?', 'Olá, tudo certo?'],
  ['Valeu, {username}', 'Valeu, ana.exemplo', 'Valeu']
])('%s', (text, known, unknown) => {
  expect(personalize(text, 'ana.exemplo')).toBe(known);
  expect(personalize(text, null)).toBe(unknown);
  expect(personalize(text, '<b>')).toBe(unknown);
});

it('um texto enorme não trava o processo', () => {
  for (const fill of ['\n', ' ', '. ', ',']) {
    const text = 'x' + fill.repeat(300_000 / fill.length) + 'y {username}', start = performance.now();
    expect(personalize(text, null)).toBe(text.slice(0, -' {username}'.length));
    expect(dmMessage.safeParse(text).success).toBe(false);
    expect(performance.now() - start).toBeLessThan(1000);
  }
});

it('mostra inteiro o destino de um botão com parênteses', () => {
  expect(extractUrl('https://example.org/guia_(novo)')?.url).toBe('https://example.org/guia_(novo)');
  expect(extractUrl('Veja (https://example.org/guia).')?.url).toBe('https://example.org/guia');
});

it('a rota dos links não informa a origem ao destino', async () => {
  const rules = await nextConfig.headers();
  const last = rules.filter((rule: { source: string }) => ['/:path*', '/r/:path*'].includes(rule.source)).flatMap((rule: { headers: { key: string; value: string }[] }) => rule.headers)
    .filter((header: { key: string }) => header.key === 'Referrer-Policy').at(-1);
  expect(last?.value).toBe('no-referrer');
});
