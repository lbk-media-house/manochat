'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { connectAccounts, findAccounts } from '@/app/(admin)/settings/actions';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Checkbox } from './ui/checkbox';
import { Input } from './ui/input';
import { Label } from './ui/label';

type Found = NonNullable<Awaited<ReturnType<typeof findAccounts>>>;
type Result = NonNullable<Awaited<ReturnType<typeof connectAccounts>>>;

const names = (list: string[]) => list.map(name => '@' + name).join(', ');

export function ConnectAccounts({ unified }: { unified: boolean }) {
  const [token, setToken] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();

  function find() {
    start(async () => {
      setError('');
      try {
        const list = await findAccounts(token);
        if (!list) return setError('O token não foi aceito. Confira a conta e as permissões na Meta.');
        const available = list.filter(account => !account.connected);
        setFound(list);
        setChosen(available.length === 1 ? [available[0].id] : []);
      } catch {
        setError('Falha ao consultar as contas. Atualize a página e tente de novo.');
      }
    });
  }

  function connect() {
    start(async () => {
      setError('');
      try {
        const done = await connectAccounts(token, chosen);
        if (!done) return setError('As contas não foram conectadas. Confira o token e tente de novo.');
        setToken('');
        setResult(done);
      } catch {
        setError('Falha ao conectar. Confira em Configurações quais contas foram salvas.');
      }
    });
  }

  if (result) return (
    <Card className="gap-4 p-5 text-sm text-pretty sm:p-6">
      <p role="status">
        {result.connected.length ? `Conectado: ${names(result.connected)}. As publicações serão lidas em seguida.`
          : 'Essas contas já estavam cadastradas. Nada mudou.'}
      </p>
      {result.unsubscribed.length > 0 && <p role="alert" className="text-destructive">
        A Meta não confirmou o recebimento de eventos de {names(result.unsubscribed)}. Abra a conta em Configurações e refaça a inscrição.
      </p>}
      {result.connected.length > 0 && <p>Cada conta começa sem regras. Crie as palavras-chave dela para responder.</p>}
      <div className="flex flex-wrap gap-3">
        <Button nativeButton={false} render={<Link href="/keywords/new" />}>Criar palavra-chave</Button>
        <Button nativeButton={false} variant="outline" render={<Link href="/settings" />}>Ver contas</Button>
      </div>
    </Card>
  );

  return (
    <Card className="gap-5 p-5 text-sm text-pretty sm:p-6">
      <p className="text-muted-foreground">
        {unified ? 'Cole o token do usuário do sistema. As contas atribuídas a ele aparecem para você escolher.'
          : 'Gere na Meta um token para a conta que deseja incluir. Cada token conecta uma conta.'}
      </p>
      <form action={find} className="space-y-1.5">
        <Label htmlFor="token">Token de acesso</Label>
        <div className="flex flex-wrap gap-2">
          <Input id="token" type="password" autoComplete="off" required maxLength={4096} value={token} disabled={pending}
            className="min-w-48 flex-1" onChange={event => { setToken(event.target.value); setFound(null); setError(''); }} />
          <Button type="submit" variant={found ? 'outline' : 'default'} disabled={pending || !token.trim()}>
            {pending && !found ? 'Conferindo' : 'Conferir contas'}
          </Button>
        </div>
      </form>
      {found && (
        <form action={connect} className="space-y-4">
          <fieldset className="space-y-3" disabled={pending}>
            <legend className="mb-3 font-medium">Contas deste token</legend>
            {found.map(account => (
              <Label key={account.id} className="min-w-0 font-normal">
                <Checkbox checked={chosen.includes(account.id)} disabled={account.connected || pending}
                  onCheckedChange={checked => setChosen(checked ? [...chosen, account.id] : chosen.filter(id => id !== account.id))} />
                <span className="min-w-0 [overflow-wrap:anywhere]">@{account.username}{account.connected && ' (já cadastrada)'}</span>
              </Label>
            ))}
          </fieldset>
          {found.every(account => account.connected)
            ? <p>Todas já estão cadastradas. Para trocar o token de uma delas, abra a conta em <Link href="/settings" className="underline">Configurações</Link>.</p>
            : <Button type="submit" disabled={pending || !chosen.length}>{pending ? 'Conectando' : 'Conectar'}</Button>}
        </form>
      )}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </Card>
  );
}
