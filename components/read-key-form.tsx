'use client';

import { useActionState, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { createKey } from '@/app/(admin)/settings/keys/actions';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

const periods = [['30', '30 dias'], ['90', '90 dias'], ['365', '1 ano']];

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        <Input readOnly value={value} aria-label={label} className="min-w-0 flex-1 basis-48 font-mono" onFocus={event => event.target.select()} />
        <Button type="button" variant="outline" onClick={async () => { await navigator.clipboard.writeText(value); setCopied(true); }}>
          {copied ? <Check /> : <Copy />}{copied ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
    </div>
  );
}

export function ReadKeyForm({ mcp, rest }: { mcp: string; rest: string }) {
  // A função intermediária evita devolver ao servidor a chave da tela anterior.
  const [created, create, pending] = useActionState((_: unknown, form: FormData) => createKey(form), null);
  return (
    <Card className="gap-6 p-5 sm:p-6">
      {created && (
        <div role="status" className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-semibold [overflow-wrap:anywhere]">Copie a chave {created.name} agora</h2>
            <p className="text-sm text-pretty text-muted-foreground">Ela não aparece de novo. Guarde em um cofre de senhas ou direto no sistema que vai usar.</p>
          </div>
          <CopyField key={created.key} label="Chave" value={created.key} />
          <CopyField label="Endereço para assistentes (MCP)" value={mcp} />
          <CopyField label="Endereço da API" value={rest} />
        </div>
      )}
      <form action={create} className="space-y-4">
        <h2 className="font-semibold">{created ? 'Criar outra chave' : 'Nova chave'}</h2>
        <div className="space-y-1.5">
          <Label htmlFor="key-name">Quem vai usar</Label>
          <Input id="key-name" name="name" required maxLength={60} autoComplete="off" placeholder="Painel de relatórios" />
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Validade</legend>
          <RadioGroup name="days" defaultValue="90" className="flex flex-wrap gap-4">
            {periods.map(([value, label]) => (
              <Label key={value} className="font-normal"><RadioGroupItem value={value} />{label}</Label>
            ))}
          </RadioGroup>
        </fieldset>
        <Button type="submit" disabled={pending}>Criar chave</Button>
      </form>
    </Card>
  );
}
