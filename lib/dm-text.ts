export const MAX_BUTTONS = 3;
export const MAX_TITLE = 20;
const NAME = '{username}';

/** Limites da Meta: 640 caracteres acima de botões ou 1.000 bytes em texto simples. Com botões, 300 bytes ficam para os links,
 * caso ela recuse o modelo e a mensagem siga em texto. Reserva espaço para o maior nome de usuário. */
export function dmFits(text: string, withButtons: boolean) {
  const longest = text.replaceAll(NAME, 'x'.repeat(30));
  const bytes = new TextEncoder().encode(longest).length;
  return withButtons ? longest.length <= 640 && bytes <= 700 : bytes <= 1000;
}

/** Texto simples, sem marcador para trocar. */
export const replyFits = (text: string) => new TextEncoder().encode(text).length <= 1000;

/** Sem um nome confiável, tira o marcador, a pontuação que o acompanha e refaz a maiúscula da frase. */
export function personalize(text: string, username: string | null) {
  if (!text.includes(NAME)) return text;
  if (username && /^[\w.]{1,30}$/.test(username)) return text.replaceAll(NAME, username);
  // Cada sequência de espaços é lida uma vez só. Senão, um texto longo com muitas quebras trava o processo.
  return text.replace(/\(@?\{username\}\)/g, NAME)
    .replace(/(^|[.!?]\s+|\n[^\S\n]*)@?\{username\}[\s,.;:!]*(\S?)/gu, (_, before: string, next: string) => before + next.toUpperCase())
    .replace(/(?:,|(?<!\s))\s*@?\{username\}/g, '');
}
