'use client';

import { useState, useTransition } from 'react';
import { FlaskConical } from 'lucide-react';
import { createVisitorInvite, saveTestVisitors } from '@/app/(admin)/settings/actions';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';

type Props = { accountId: string; visitors: string[]; replies: boolean; revision: number; active: boolean };

export function TestVisitors({ accountId, visitors, replies, revision, active }: Props) {
  const [ids, setIds] = useState(visitors.join('\n'));
  const [allow, setAllow] = useState(replies);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [pending, start] = useTransition();

  function invite() {
    start(async () => {
      setError('');
      try {
        const next = await createVisitorInvite(accountId, revision);
        setCode(next);
        if (!next) setError('Confira a conexão e atualize a página para gerar outro código.');
      } catch {
        setError('Falha ao gerar o código. Atualize a página.');
      }
    });
  }

  function save() {
    start(async () => {
      setError('');
      try {
        const ok = await saveTestVisitors(accountId, { ids, replies: allow, revision });
        if (!ok) setError('Confira os IDs. Se a lista mudou em outra aba, atualize a página.');
      } catch {
        setError('Falha ao salvar. Atualize a página e confira a lista.');
      }
    });
  }

  return (
    <Card id="visitors" className="gap-4 p-5 sm:p-6 text-sm text-pretty">
      <h2 className="flex items-center gap-2 font-semibold text-base">
        <FlaskConical className="size-4 text-muted-foreground" /> Visitantes de teste
      </h2>
      <p role="status" className="text-brand-ink font-medium">
        {replies ? 'Respostas privadas ativas' : 'Somente recebimento'} · <span className="whitespace-nowrap">{visitors.length === 1 ? '1 ID salvo' : visitors.length + ' IDs salvos'}</span>
      </p>
      {!active && <p>Reconecte a conta para gerar convites ou autorizar envios.</p>}
      {!replies && active && (
        <div className="space-y-3">
          <p>Peça ao visitante que envie o código por DM. Copie o ID da coluna De em <a href="/events?status=test_identified" className="underline">Eventos</a> e confira quem enviou antes de incluí-lo na lista.</p>
          <Button variant="outline" disabled={pending || !active} onClick={invite}>Gerar código de uso único</Button>
          {code && <div role="status" className="space-y-2">
            <code className="block select-all break-all rounded-md bg-muted px-3 py-2">{code}</code>
            <p className="text-muted-foreground">Válido por 10 minutos. Gerar outro código ou salvar a lista cancela este convite.</p>
          </div>}
        </div>
      )}
      <form action={save} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="visitor-ids">IDs autorizados</Label>
          <Textarea id="visitor-ids" value={ids} disabled={pending} maxLength={1800} rows={3}
            placeholder="Um ID numérico por linha" aria-describedby="visitor-help" spellCheck={false}
            onChange={event => { setIds(event.target.value); setAllow(false); setError(''); }} />
          <p id="visitor-help" className="text-muted-foreground text-balance">
            Use até 50 IDs desta integração. Sem IDs, ninguém recebe DM.
          </p>
        </div>
        <Label className="items-start leading-5" htmlFor="visitor-replies">
          <Checkbox id="visitor-replies" className="mt-0.5" checked={allow} disabled={!ids.trim() || pending || !active}
            onCheckedChange={checked => setAllow(checked)} />
          Permitir DMs reais para os IDs da lista
        </Label>
        <p className="text-muted-foreground">
          Sem essa permissão, as mensagens autorizadas aparecem apenas em Eventos. Salvar invalida os envios pendentes. Comentários públicos, moderação e IA ficam desativados.
        </p>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <Button type="submit" disabled={pending}>{pending ? 'Aguarde' : 'Salvar visitantes'}</Button>
      </form>
    </Card>
  );
}
