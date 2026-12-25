import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { accounts, db } from '@/lib/db';
import { selectedAccount } from '@/lib/accounts';

const { jar } = vi.hoisted(() => ({ jar: { value: undefined as string | undefined } }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => name === 'account' && jar.value ? { value: jar.value } : undefined }) }));

const add = async (igUserId: string) => (await db.insert(accounts).values({
  igUserId, igUsername: 'conta_' + igUserId, igAccessToken: '', metaAppId: '1', webhookVerifyToken: 'v', createdAt: new Date(Date.UTC(2026, 0, Number(igUserId)))
}).returning())[0].id;

beforeEach(async () => { jar.value = undefined; await db.delete(accounts); });
afterAll(async () => { await db.delete(accounts); });

it('com uma conta, ela vale sempre e o painel não mostra a coluna', async () => {
  expect(await selectedAccount()).toEqual({ list: [], selected: null, showAccount: false });
  const id = await add('1');
  jar.value = 'antiga';
  expect(await selectedAccount()).toMatchObject({ selected: { id }, showAccount: false });
});

it('com várias, mostra todas até haver uma escolha válida e nunca expõe a credencial', async () => {
  const second = await add('2');
  const first = await add('1');
  for (const value of [undefined, 'apagada', "' or 1=1 --"]) {
    jar.value = value;
    expect(await selectedAccount()).toMatchObject({ selected: null, showAccount: true });
  }
  jar.value = second;
  const { list, selected, showAccount } = await selectedAccount();
  expect(list.map(account => account.id)).toEqual([first, second]);
  expect(selected?.id).toBe(second);
  expect(showAccount).toBe(false);
  expect(Object.keys(list[0])).toEqual(['id', 'igUsername']);
});
