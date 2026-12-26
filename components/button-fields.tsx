import { Plus, X } from 'lucide-react';
import { MAX_BUTTONS, MAX_TITLE } from '@/lib/dm-text';
import { Button } from './ui/button';
import { Input } from './ui/input';

export type DmButton = { id?: string; title: string; url: string; people?: number };

export function ButtonFields({ value, onChange }: { value: DmButton[]; onChange: (value: DmButton[]) => void }) {
  const change = (at: number, part: Partial<DmButton>) => onChange(value.map((button, i) => i === at ? { ...button, ...part } : button));
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="text-sm font-medium">Botões com link (opcional)</legend>
      <p className="text-sm text-pretty text-muted-foreground">Aparecem abaixo da mensagem. O painel conta quantas pessoas clicaram.</p>
      {value.map((button, i) => (
        <div key={i} className="space-y-2 rounded-md border p-3">
          <div className="flex flex-wrap gap-2">
            <Input aria-label={`Texto do botão ${i + 1}`} className="w-full sm:w-44" required maxLength={MAX_TITLE} placeholder="Abrir o guia"
              value={button.title} onChange={e => change(i, { title: e.target.value })} />
            <Input aria-label={`Link do botão ${i + 1}`} className="min-w-0 flex-1" required type="url" pattern="https?://.+" title="Comece com https://" maxLength={2000} placeholder="https://"
              value={button.url} onChange={e => change(i, { url: e.target.value })} />
            <Button type="button" variant="outline" size="icon" aria-label={`Remover o botão ${i + 1}`} onClick={() => onChange(value.filter((_, at) => at !== i))}><X /></Button>
          </div>
          {button.people !== undefined && (
            <p className="text-sm text-muted-foreground">{button.people === 1 ? '1 pessoa clicou' : `${button.people.toLocaleString('pt-BR')} pessoas clicaram`}</p>
          )}
        </div>
      ))}
      {value.length < MAX_BUTTONS && (
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...value, { title: '', url: '' }])}><Plus /> Adicionar botão</Button>
      )}
    </fieldset>
  );
}
