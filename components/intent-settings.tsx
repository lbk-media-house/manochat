'use client';

import { useState } from 'react';
import { intentModes, type IntentMode } from '@/lib/intent/types';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Textarea } from './ui/textarea';
import { validReviewPhrases } from '@/lib/intent/phrases';

const options = {
  inherit: ['Padrão da conta', 'Usa a escolha de Configurações, inclusive quando ela mudar.'],
  exact: ['Somente o termo', 'Envia se o texto inteiro for o termo ou uma variação cadastrada. Revise as outras correspondências em Eventos.'],
  ai: ['Termo e pedidos por IA', 'Envia o termo isolado. Com mais texto, a IA pode autorizar o envio. Sem confirmação, aguarda revisão.'],
  review: ['Revisão manual', 'Toda correspondência aguarda sua liberação em Eventos.'],
  any: ['Qualquer ocorrência', 'Pode enviar até em uma crítica ou recusa. As expressões para revisão continuam valendo.']
} as const;

export function IntentModeField({ initial, allowInherit = false }: { initial: IntentMode | null; allowInherit?: boolean }) {
  const [mode, setMode] = useState<keyof typeof options>(initial ?? (allowInherit ? 'inherit' : 'exact'));
  const modes = allowInherit ? ['inherit' as const, ...intentModes] : intentModes;
  const items = modes.map(value => ({ value, label: options[value][0] }));
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor="intent-mode">Quando enviar a DM</Label>
      <Select name="intentMode" items={items} value={mode} onValueChange={v => { if (v) setMode(v); }}>
        <SelectTrigger id="intent-mode" aria-describedby="intent-help" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
        </SelectContent>
      </Select>
      <p id="intent-help" aria-live="polite" className="text-sm text-pretty text-muted-foreground">{options[mode][1]}</p>
    </div>
  );
}

export function ReviewPhrases({ initial }: { initial: string[] }) {
  return (
    <div className="space-y-2">
      <Label htmlFor="review-phrases">Expressões para revisão</Label>
      <Textarea id="review-phrases" name="reviewPhrases" defaultValue={initial.join('\n')} maxLength={6100} rows={3}
        aria-describedby="phrases-help" placeholder="Uma expressão por linha"
        onChange={event => {
          const field = event.currentTarget;
          field.setCustomValidity(validReviewPhrases(field.value) ? '' : 'Use até 50 expressões com letras ou números e até 120 caracteres por linha.');
        }} />
      <p id="phrases-help" className="text-sm text-pretty text-muted-foreground">
        Se uma delas aparecer, a DM aguarda revisão em qualquer regra desta conta. Use até 50 linhas com até 120 caracteres cada.
      </p>
    </div>
  );
}
