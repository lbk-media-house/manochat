/** Identificador aleatório na forma curta usada em endereços públicos. */
export const toToken = (id: string) => Buffer.from(id.replaceAll('-', ''), 'hex').toString('base64url');

export function fromToken(token: string) {
  if (!/^[\w-]{22}$/.test(token)) return null;
  const id = Buffer.from(token, 'base64url').toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  // O último caractere tem bits ignorados na leitura. Só a forma emitida vale.
  return toToken(id) === token ? id : null;
}
