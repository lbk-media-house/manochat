'use client';

import { useState, useTransition } from 'react';
import { Check, Copy } from 'lucide-react';
import { shareReport } from '@/app/(admin)/keywords/actions';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export function ReportLink({ id, url }: { id: string; url: string | null }) {
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const change = (open: boolean) => start(async () => {
    setCopied(false);
    setFailed(false);
    try { await shareReport(id, open); } catch { setFailed(true); }
  });

  return (
    <Card className="gap-4 p-5">
      <div className="space-y-1">
        <h2 className="font-medium">Link público</h2>
        <p className="text-sm text-pretty text-muted-foreground">
          Quem tiver o link vê estes números, as publicações e os botões, sem entrar no painel. Mensagens e nomes de quem escreveu ficam de fora.
        </p>
      </div>
      {url ? (
        <div className="flex flex-wrap gap-2">
          <Input readOnly value={url} aria-label="Endereço do relatório" className="min-w-0 flex-1 basis-64" onFocus={event => event.target.select()} />
          <Button type="button" onClick={async () => { await navigator.clipboard.writeText(url); setCopied(true); }}>{copied ? <Check /> : <Copy />}{copied ? 'Copiado' : 'Copiar'}</Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => change(false)}>Desativar link</Button>
        </div>
      ) : <Button type="button" variant="outline" className="w-fit" disabled={pending} onClick={() => change(true)}>Criar link público</Button>}
      {failed && <p role="alert" className="text-sm text-destructive">Não foi possível salvar. Tente de novo.</p>}
    </Card>
  );
}
