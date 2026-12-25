import { cache } from 'react';
import { cookies } from 'next/headers';
import { asc } from 'drizzle-orm';
import { accounts, db } from '@/lib/db';

export const ACCOUNT_COOKIE = 'account';

export const listAccounts = cache(() =>
  db.select({ id: accounts.id, igUsername: accounts.igUsername }).from(accounts)
    .orderBy(asc(accounts.createdAt), asc(accounts.id)));

// O seletor só filtra a leitura. Quem grava recebe o ID da conta mostrada na própria tela.
export async function selectedAccount() {
  const list = await listAccounts();
  const wanted = (await cookies()).get(ACCOUNT_COOKIE)?.value;
  const selected = list.length === 1 ? list[0] : list.find(account => account.id === wanted) ?? null;
  return { list, selected, showAccount: list.length > 1 && !selected };
}
