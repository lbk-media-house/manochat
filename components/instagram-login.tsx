import { AtSign } from 'lucide-react';
import { startLogin } from '@/app/(admin)/settings/actions';
import { Button } from './ui/button';

const problems: Record<string, string> = {
  cancelled: 'O login foi cancelado no Instagram. Nada mudou.',
  expired: 'Este login não vale mais. Comece de novo por aqui.',
  failed: 'A Meta não confirmou o login. Confira a URL de retorno e as permissões do app.',
  permissions: 'Faltou autorizar mensagens ou comentários. Entre de novo e mantenha as duas permissões.',
  other: 'O login foi feito com outra conta. Entre com a conta mostrada nesta página.'
};

export function InstagramLogin({ accountId = null, outcome, quiet }: { accountId?: string | null; outcome?: string; quiet?: boolean }) {
  const problem = outcome && Object.hasOwn(problems, outcome) ? problems[outcome] : null;
  return (
    <form action={startLogin.bind(null, accountId)} className="space-y-2">
      <Button type="submit" variant={quiet ? 'outline' : 'default'}><AtSign/> {accountId ? 'Reconectar' : 'Entrar'} com o Instagram</Button>
      {problem && <p role="alert" className="text-sm text-pretty text-destructive">{problem}</p>}
    </form>
  );
}
