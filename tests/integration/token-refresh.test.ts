import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { accounts, db } from '@/lib/db';
import { decrypt, encrypt } from '@/lib/crypto';
import { renewTokenIfDue } from '@/lib/ig/maintenance';
import { tokenRefreshEnabled } from '@/lib/ig/connection';

const day = 86400000;
const owner = { user_id: '101', username: 'conta_exemplo' };
const renewed = { access_token: 'novo-de-teste', token_type: 'bearer', expires_in: 5183944 };
const request = vi.fn();
const account = async () => (await db.select().from(accounts))[0];

beforeEach(async () => {
  vi.stubEnv('MASTER_KEY', randomBytes(32).toString('hex'));
  vi.stubEnv('MANOCHAT_MODE', 'live');
  vi.stubEnv('MANOCHAT_TOKEN_REFRESH', 'auto');
  vi.stubGlobal('fetch', request.mockReset());
  await db.delete(accounts);
  await db.insert(accounts).values({
    igUserId: owner.user_id, igUsername: 'original', igAccessToken: encrypt('anterior-de-teste'),
    metaAppId: '102', webhookVerifyToken: '', updatedAt: new Date(Date.now() - 2 * day)
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('Renovação da autorização do Instagram', () => {
  it('confere as duas identidades na v27, grava o token cifrado e respeita a validade informada', async () => {
    request.mockResolvedValueOnce(Response.json(owner))
      .mockResolvedValueOnce(Response.json(renewed)).mockResolvedValueOnce(Response.json(owner));
    const start = Date.now();
    expect(await renewTokenIfDue()).toBe(true);
    expect(await renewTokenIfDue()).toBe(false);
    expect(request).toHaveBeenCalledTimes(3);
    for (const [index, value] of [[0, 'anterior-de-teste'], [2, renewed.access_token]] as const) {
      const [url, options] = request.mock.calls[index];
      expect(url.origin + url.pathname).toBe('https://graph.instagram.com/v27.0/me');
      expect(Object.fromEntries(url.searchParams)).toEqual({ fields: 'user_id,username' });
      expect(options.headers.Authorization).toBe('Bearer ' + value);
    }
    const [url, options] = request.mock.calls[1];
    expect(url.origin + url.pathname).toBe('https://graph.instagram.com/refresh_access_token');
    expect(Object.fromEntries(url.searchParams)).toEqual({ grant_type: 'ig_refresh_token', access_token: 'anterior-de-teste' });
    expect(options).toMatchObject({ method: 'GET', redirect: 'error', cache: 'no-store' });
    expect(options.signal).toBeInstanceOf(AbortSignal);
    const saved = await account();
    expect(saved.igUsername).toBe(owner.username);
    expect(saved.igAccessToken).not.toBe(renewed.access_token);
    expect(decrypt(saved.igAccessToken)).toBe(renewed.access_token);
    expect(saved.tokenExpiresAt!.getTime()).toBeGreaterThanOrEqual(start + renewed.expires_in * 1000);
    expect(saved.tokenExpiresAt!.getTime()).toBeLessThanOrEqual(Date.now() + renewed.expires_in * 1000);
  });

  it('renova perto do vencimento, inclusive se a Meta mantiver a mesma credencial', async () => {
    await db.update(accounts).set({ tokenExpiresAt: new Date(Date.now() + 5 * day) });
    request.mockResolvedValueOnce(Response.json(owner))
      .mockResolvedValueOnce(Response.json({ ...renewed, access_token: 'anterior-de-teste' }))
      .mockResolvedValueOnce(Response.json(owner));
    expect(await renewTokenIfDue()).toBe(true);
    expect((await account()).tokenExpiresAt!.getTime()).toBeGreaterThan(Date.now() + 59 * day);
  });

  it('sem adesão, na demonstração ou com conta inativa não faz chamadas', async () => {
    for (const mode of [undefined, 'manual']) {
      vi.stubEnv('MANOCHAT_TOKEN_REFRESH', mode);
      expect(await renewTokenIfDue()).toBe(false);
    }
    vi.stubEnv('MANOCHAT_TOKEN_REFRESH', 'auto');
    vi.stubEnv('MANOCHAT_MODE', 'demo');
    expect(await renewTokenIfDue()).toBe(false);
    vi.stubEnv('MANOCHAT_MODE', 'live');
    await db.update(accounts).set({ isActive: false });
    expect(await renewTokenIfDue()).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it('recusa um modo desconhecido sem reproduzir a entrada', () => {
    vi.stubEnv('MANOCHAT_TOKEN_REFRESH', 'entrada-invalida');
    expect(tokenRefreshEnabled).toThrow(/MANOCHAT_TOKEN_REFRESH/);
    expect(tokenRefreshEnabled).not.toThrow(/entrada-invalida/);
  });

  it('ignora credenciais recentes, distantes do vencimento ou já vencidas', async () => {
    for (const [age, remaining] of [[23 / 24, null], [2, 11], [30, -1]] as const) {
      await db.update(accounts).set({ updatedAt: new Date(Date.now() - age * day),
        tokenExpiresAt: remaining === null ? null : new Date(Date.now() + remaining * day) });
      expect(await renewTokenIfDue()).toBe(false);
    }
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    { ...renewed, expires_in: 0 }, { ...renewed, expires_in: '3600' },
    { ...renewed, expires_in: 999999999 }, { ...renewed, token_type: 'invalid' },
    { ...renewed, access_token: ' ' }, { ...renewed, access_token: 'x'.repeat(4097) },
    { ...renewed, error: { message: 'não exibir' } }
  ])('descarta uma resposta inconsistente sem expor o conteúdo, caso %#', async body => {
    const original = await account();
    request.mockResolvedValueOnce(Response.json(owner)).mockResolvedValueOnce(Response.json(body));
    await expect(renewTokenIfDue()).rejects.toThrow(/^A Meta não confirmou a renovação\.$/);
    expect(await account()).toEqual(original);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('recusa erro HTTP mesmo que o corpo contenha um token e permite nova tentativa', async () => {
    const original = await account();
    request.mockResolvedValueOnce(Response.json(owner))
      .mockResolvedValueOnce(Response.json(renewed, { status: 429 }));
    await expect(renewTokenIfDue()).rejects.toThrow(/^A Meta não confirmou a renovação\.$/);
    expect(await account()).toEqual(original);
    request.mockResolvedValueOnce(Response.json(owner))
      .mockResolvedValueOnce(Response.json(renewed)).mockResolvedValueOnce(Response.json(owner));
    expect(await renewTokenIfDue()).toBe(true);
  });

  it('não revela a URL em erros de rede e preserva o banco', async () => {
    const original = await account();
    request.mockResolvedValueOnce(Response.json(owner)).mockImplementationOnce(async url => { throw new Error(url.href); });
    await expect(renewTokenIfDue()).rejects.toThrow(/^A Meta não confirmou a renovação\.$/);
    expect(await account()).toEqual(original);
  });

  it.each([0, 2])('exige a conta original na consulta %i', async index => {
    const original = await account();
    const wrong = { ...owner, user_id: '202' };
    request.mockResolvedValueOnce(Response.json(index === 0 ? wrong : owner))
      .mockResolvedValueOnce(Response.json(renewed)).mockResolvedValueOnce(Response.json(wrong));
    await expect(renewTokenIfDue()).rejects.toThrow(/outra conta/);
    expect(await account()).toEqual(original);
    expect(request).toHaveBeenCalledTimes(index + 1);
  });

  it.each([true, false])('cancela antes de renovar se a conta mudou durante a identificação, ativa %s', async isActive => {
    const replacement = encrypt(isActive ? 'troca-manual' : 'REVOKED');
    request.mockImplementationOnce(async () => {
      await db.update(accounts).set({ isActive, igAccessToken: replacement });
      return Response.json(owner);
    });
    expect(await renewTokenIfDue()).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
    expect(await account()).toMatchObject({ isActive, igAccessToken: replacement, tokenExpiresAt: null });
  });

  it.each([true, false])('respeita uma troca ou revogação concorrente, conta ativa %s', async isActive => {
    const replacement = encrypt(isActive ? 'troca-manual' : 'REVOKED');
    request.mockResolvedValueOnce(Response.json(owner)).mockResolvedValueOnce(Response.json(renewed))
      .mockImplementationOnce(async () => {
        await db.update(accounts).set({ isActive, igAccessToken: replacement });
        return Response.json(owner);
      });
    expect(await renewTokenIfDue()).toBe(false);
    expect(await account()).toMatchObject({ isActive, igAccessToken: replacement, tokenExpiresAt: null });
  });
});
