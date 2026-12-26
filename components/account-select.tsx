'use client';

import { usePathname, useRouter } from 'next/navigation';
import { AtSign } from 'lucide-react';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';

export type AccountOption = { id: string; igUsername: string };

const option = (account: AccountOption) => ({ label: '@' + account.igUsername, value: account.id });

function AccountOptions({ items }: { items: { label: string; value: string }[] }) {
  return <SelectContent>
    {items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
  </SelectContent>;
}

export function AccountField({ accounts, value, onChange, disabled }: {
  accounts: AccountOption[]; value: string; onChange: (id: string) => void; disabled?: boolean;
}) {
  if (accounts.length < 2) return null;
  const items = accounts.map(option);
  return (
    <div className="space-y-1.5">
      <Label id="account-label">Conta do Instagram</Label>
      <Select items={items} disabled={disabled} value={value || null} onValueChange={id => onChange(id ?? '')}>
        <SelectTrigger aria-labelledby="account-label" className="w-full">
          <SelectValue placeholder="Escolha a conta" />
        </SelectTrigger>
        <AccountOptions items={items} />
      </Select>
    </div>
  );
}

// Parâmetros que só fazem sentido na conta anterior.
const SCOPED = ['keyword', 'page', 'after'];

export function AccountSwitcher({ accounts, selected }: { accounts: AccountOption[]; selected: string | null }) {
  const router = useRouter();
  const path = usePathname();
  // Nestas telas a conta faz parte do que está sendo editado.
  if (accounts.length < 2 || path.startsWith('/keywords/') || path.startsWith('/inbox/') || path.startsWith('/settings')) return null;
  const items = [{ label: 'Todas as contas', value: '' }, ...accounts.map(option)];

  function change(id: string | null) {
    document.cookie = 'account=' + (id ?? '') + '; Path=/; Max-Age=31536000; SameSite=Lax';
    const params = new URLSearchParams(window.location.search);
    SCOPED.forEach(key => params.delete(key));
    router.replace(params.size ? path + '?' + params : path);
    router.refresh();
  }

  return (
    <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 pt-4 sm:px-6">
      <AtSign className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <Select items={items} value={selected ?? ''} onValueChange={change}>
        <SelectTrigger aria-label="Conta do Instagram" className="max-w-full"><SelectValue /></SelectTrigger>
        <AccountOptions items={items} />
      </Select>
    </div>
  );
}
