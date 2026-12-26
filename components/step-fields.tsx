import type { ReactNode } from 'react';
import { dmFits, MAX_TITLE } from '@/lib/dm-text';
import { MAX_SECOND_DELAY } from '@/lib/step-limits';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Switch } from './ui/switch';
import { Textarea } from './ui/textarea';

type Ask = { message: string; button: string } | null;
export type Steps = { opening: Ask; follow: Ask; second: { message: string; delayMin: number } | null };

const DEFAULTS = {
  opening: { message: 'Oi, {username}! Toque no botão para receber.', button: 'Quero receber' },
  follow: { message: 'Siga a nossa conta e depois toque no botão para receber.', button: 'Já sigo' },
  second: { message: '', delayMin: 30 }
};

export const stepsFit = ({ opening, follow, second }: Steps) =>
  [opening, follow].every(step => !step || dmFits(step.message.trim(), true)) && (!second || dmFits(second.message.trim(), false));

function Step({ id, title, help, checked, onToggle, children }: { id: string; title: string; help: string; checked: boolean; onToggle: (on: boolean) => void; children: ReactNode }) {
  return (
    <div className="space-y-3 rounded-md border p-3">
      <div className="flex items-start gap-3">
        <Switch id={id} checked={checked} onCheckedChange={onToggle} aria-describedby={id + '-help'} className="mt-0.5" />
        <div className="min-w-0 space-y-1">
          <Label htmlFor={id} className="leading-snug text-balance">{title}</Label>
          <p id={id + '-help'} className="text-sm text-balance text-muted-foreground">{help}</p>
        </div>
      </div>
      {checked && <div className="space-y-2">{children}</div>}
    </div>
  );
}

function Message({ label, value, withButton, onChange }: { label: string; value: string; withButton: boolean; onChange: (value: string) => void }) {
  const tooLong = !dmFits(value.trim(), withButton);
  return (
    <>
      <Textarea aria-label={label} required rows={2} maxLength={1000} value={value} onChange={e => onChange(e.target.value)} aria-invalid={tooLong} />
      {tooLong && <p role="alert" className="text-sm text-destructive">{withButton ? 'Use até 640 caracteres.' : 'Use até 1.000 caracteres.'} Acentos e emojis ocupam mais.</p>}
    </>
  );
}

export function StepFields({ value, onChange }: { value: Steps; onChange: (value: Steps) => void }) {
  const toggle = (key: keyof Steps) => (on: boolean) => onChange({ ...value, [key]: on ? DEFAULTS[key] : null });
  const ask = (key: 'opening' | 'follow', label: string) => {
    const step = value[key];
    return step && (
      <>
        <Message label={label} withButton value={step.message} onChange={message => onChange({ ...value, [key]: { ...step, message } })} />
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor={`kw-${key}-button`} className="font-normal">Texto do botão</Label>
          <Input id={`kw-${key}-button`} className="w-48" required maxLength={MAX_TITLE} value={step.button} onChange={e => onChange({ ...value, [key]: { ...step, button: e.target.value } })} />
        </div>
      </>
    );
  };
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="text-sm font-medium text-balance">Antes e depois da mensagem (opcional)</legend>
      <Step id="kw-opening" title="Pedir um toque antes de enviar" checked={value.opening !== null} onToggle={toggle('opening')}
        help="Quem comenta recebe um convite com botão. A mensagem chega depois do toque.">
        {ask('opening', 'Texto do convite')}
      </Step>
      <Step id="kw-follow" title="Pedir para seguir a conta" checked={value.follow !== null} onToggle={toggle('follow')}
        help="Quem já segue recebe a mensagem sem este pedido. Se o Instagram não informar, o toque no botão libera a mensagem.">
        {ask('follow', 'Texto do pedido')}
      </Step>
      {(value.opening || value.follow) && <p className="text-sm text-pretty text-muted-foreground">Se a conta já estava conectada antes destas etapas, refaça a inscrição de eventos em Configurações para receber os toques.</p>}
      <Step id="kw-second" title="Enviar uma segunda mensagem" checked={value.second !== null} onToggle={toggle('second')}
        help={value.opening || value.follow ? 'Vai para quem tocou em um botão ou escreveu para a conta.' : 'Vai para quem escreveu para a conta. Para alcançar quem comenta, ligue uma das opções acima.'}>
        {value.second && (
          <>
            <Message label="Texto da segunda mensagem" withButton={false} value={value.second.message} onChange={message => onChange({ ...value, second: { ...value.second!, message } })} />
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="kw-delay" className="font-normal">Espera em minutos</Label>
              <Input id="kw-delay" type="number" className="w-24" required min={0} max={MAX_SECOND_DELAY} step={1} value={value.second.delayMin}
                onChange={e => onChange({ ...value, second: { ...value.second!, delayMin: e.target.valueAsNumber } })} />
            </div>
          </>
        )}
      </Step>
    </fieldset>
  );
}
