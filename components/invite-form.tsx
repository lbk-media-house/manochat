'use client';

import { useActionState } from 'react';
import { invite } from '@/app/(admin)/settings/team/actions';
import { CopyField } from '@/components/copy-field';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

const choices = [
  ['member', 'Colaboração', 'Cuida de regras, eventos, conversas e moderação, e vê as métricas.'],
  ['admin', 'Administração', 'Faz tudo isso e também cuida das contas, dos ajustes de envio, das chaves e da equipe.']
];

export function InviteForm() {
  // A função intermediária evita devolver ao servidor o link da tela anterior.
  const [created, create, pending] = useActionState((_: unknown, form: FormData) => invite(form), null);
  return (
    <Card className="gap-6 p-5 sm:p-6">
      {created?.link && (
        <div role="status" className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-semibold text-balance [overflow-wrap:anywhere]">Envie este link para {created.email}</h2>
            <p className="text-sm text-pretty text-muted-foreground">O link serve uma vez, vale por 7 dias e não aparece de novo. Quem abrir cria a própria senha, então envie só para essa pessoa.</p>
          </div>
          <CopyField key={created.link} label="Link do convite" value={created.link} />
        </div>
      )}
      <form action={create} className="space-y-4">
        <h2 className="font-semibold">{created?.link ? 'Convidar outra pessoa' : 'Convidar uma pessoa'}</h2>
        <div className="space-y-1.5">
          <Label htmlFor="invite-email">E-mail</Label>
          <Input id="invite-email" name="email" type="email" required maxLength={254} autoComplete="off" />
        </div>
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-medium">Acesso</legend>
          <RadioGroup name="role" defaultValue="member" className="gap-3">
            {choices.map(([value, label, help]) => (
              <Label key={value} className="items-start leading-normal font-normal"><RadioGroupItem value={value} className="mt-0.5" />
                <span className="space-y-0.5"><span className="block font-medium">{label}</span><span className="block text-pretty text-muted-foreground">{help}</span></span>
              </Label>
            ))}
          </RadioGroup>
        </fieldset>
        {created && !created.link && <p role="alert" className="text-sm text-pretty text-destructive">{created.email} já faz parte da equipe.</p>}
        <Button type="submit" disabled={pending}>Criar convite</Button>
      </form>
    </Card>
  );
}
