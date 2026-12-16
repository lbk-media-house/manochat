function fold(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function normalize(text: string): string {
  return fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Símbolos podem mudar o sentido da mensagem mesmo sem acrescentar palavras.
export function normalizeForIntent(text: string): string {
  return fold(text).replace(/[\p{P}\s]+/gu, ' ').trim();
}
