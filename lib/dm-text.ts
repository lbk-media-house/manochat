export const MAX_BUTTONS = 3;
export const MAX_TITLE = 20;
const NAME = '{username}';

/** Limites da Meta: 640 caracteres acima de botões ou 1.000 bytes em texto simples. Reserva espaço para o maior nome de usuário. */
export function dmFits(text: string, withButtons: boolean) {
  const longest = text.replaceAll(NAME, 'x'.repeat(30));
  return withButtons ? longest.length <= 640 : new TextEncoder().encode(longest).length <= 1000;
}

/** Sem um nome confiável, tira o marcador e a vírgula que o acompanha. */
export function personalize(text: string, username: string | null) {
  if (!text.includes(NAME)) return text;
  if (username && /^[\w.]{1,30}$/.test(username)) return text.replaceAll(NAME, username);
  const rest = text.replace(/,?\s*@?\{username\}/g, '');
  if (!/^@?\{username\}/.test(text)) return rest;
  const start = rest.replace(/^[\s,.;:!]+/, '');
  return start.charAt(0).toUpperCase() + start.slice(1);
}
