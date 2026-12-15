'use client';
import { signIn } from 'next-auth/react';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [error, setError] = useState('');
  const router = useRouter();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const res = await signIn('credentials', { email, password, totp, redirect: false });
    if (res?.error) setError('Credenciais inválidas (ou código 2FA)');
    else router.replace('/');
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm gap-0 p-6 sm:p-8">
        <form onSubmit={onSubmit} className="space-y-4">
          <h1 className="text-2xl font-semibold tracking-tight">Mano<span className="text-brand-ink">Chat</span></h1>
          <div className="space-y-1.5">
            <Label htmlFor="login-email">Email</Label>
            <Input id="login-email" type="email" placeholder="voce@example.org" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="login-password">Senha</Label>
            <Input id="login-password" type="password" placeholder="senha" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="login-totp">Código 2FA (se ativado)</Label>
            <Input id="login-totp" type="text" inputMode="numeric" maxLength={14} placeholder="código 2FA (se ativado)" autoComplete="one-time-code" value={totp} onChange={e=>setTotp(e.target.value)} className="font-mono tracking-widest text-center" />
          </div>
          {error && <p className="text-destructive text-sm">{error}</p>}
          <Button type="submit" className="w-full">Entrar</Button>
          <p className="text-xs text-muted-foreground text-center">Se ativou a verificação em duas etapas, use o código do aplicativo ou um código de recuperação.</p>
        </form>
      </Card>
    </div>
  );
}
