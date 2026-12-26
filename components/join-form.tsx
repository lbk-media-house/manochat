'use client';

import { useActionState } from 'react';
import { join } from '@/app/invite/[token]/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function JoinForm({ code, email }: { code: string; email: string }) {
  const [refused, create, pending] = useActionState(join.bind(null, code), null);
  return (
    <form action={create} className="space-y-4">
      <div className="space-y-1">
        <h1 className="font-semibold">Crie seu acesso</h1>
        <p className="text-sm text-pretty text-muted-foreground">Você vai entrar com este e-mail e a senha que escolher agora.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="join-email">E-mail</Label>
        <Input id="join-email" type="email" readOnly value={email} autoComplete="username" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="join-name">Seu nome</Label>
        <Input id="join-name" name="name" defaultValue={refused?.name} required maxLength={80} autoComplete="name" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="join-password">Senha</Label>
        <Input id="join-password" name="password" type="password" required minLength={14} maxLength={72} autoComplete="new-password" aria-describedby="join-help" />
        <p id="join-help" className="text-sm text-pretty text-muted-foreground">Use pelo menos 14 caracteres.</p>
      </div>
      {refused && <p role="alert" className="text-sm text-pretty text-destructive">{refused.problem}</p>}
      <Button type="submit" className="w-full" disabled={pending}>Criar acesso</Button>
    </form>
  );
}
