export const loginTypes = ['instagram', 'unified'] as const;

export class LoginConfigError extends Error {}

export function instagramLogin(): (typeof loginTypes)[number] {
  const login = process.env.MANOCHAT_IG_LOGIN ?? 'instagram';
  if (login !== 'instagram' && login !== 'unified') {
    throw new LoginConfigError('MANOCHAT_IG_LOGIN deve ser instagram ou unified.');
  }
  return login;
}

export function graphBase() {
  return instagramLogin() === 'unified' ? 'https://graph.facebook.com/v27.0' : 'https://graph.instagram.com/v27.0';
}

export function accountNode(id: string) {
  if (instagramLogin() === 'instagram') return 'me';
  if (!/^[1-9][0-9]{0,31}$/.test(id)) throw new Error('Conta inválida');
  return id;
}
