'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { importRules } from '@/app/(admin)/keywords/actions';
import { AccountField, type AccountOption } from '@/components/account-select';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

/** O Excel em português ainda grava CSV na codificação antiga do Windows. */
function decode(bytes: ArrayBuffer) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

export function ImportForm({ accounts, accountId: initial, example, maxFile }: { accounts: AccountOption[]; accountId: string; example: string; maxFile: number }) {
  const [accountId, setAccountId] = useState(initial);
  const [rules, setRules] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof importRules>> | null>(null);
  const [pending, start] = useTransition();
  const tooLong = rules.length > maxFile;

  function change(text: string) { setRules(text); setResult(null); }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    const form = new FormData();
    form.set('accountId', accountId);
    form.set('rules', rules);
    start(async () => {
      const done = await importRules(form);
      setResult(done);
      if (done.created) setRules('');
    });
  }

  return (
    <Card className="p-5 sm:p-6">
      <form onSubmit={submit} className="space-y-5">
        <AccountField accounts={accounts} value={accountId} onChange={id => { setAccountId(id); setResult(null); }} disabled={pending} />
        <div className="space-y-1.5">
          <Label htmlFor="import-file">Arquivo CSV</Label>
          <Input id="import-file" type="file" accept=".csv,.tsv,.txt,text/csv"
            // Permite escolher o mesmo arquivo depois de corrigir a planilha.
            onClick={event => { event.currentTarget.value = ''; }}
            onChange={async event => {
            const file = event.currentTarget.files?.[0];
            if (!file) return;
            change(file.size > maxFile ? 'x'.repeat(maxFile + 1) : decode(await file.arrayBuffer()));
          }} />
          <p className="text-sm text-pretty text-muted-foreground">
            <a className="underline" download="modelo-de-regras.csv" href={'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + example)}>Baixe o modelo</a> para ver as colunas. Só <strong className="font-medium">palavra</strong> e <strong className="font-medium">mensagem</strong> são obrigatórias.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="import-text">Conteúdo da planilha</Label>
          <Textarea id="import-text" value={tooLong ? '' : rules} onChange={event => change(event.target.value)} rows={8} wrap="off" spellCheck={false} className="max-h-96 overflow-auto font-mono text-sm" aria-describedby="import-help" />
          <p id="import-help" className="text-sm text-pretty text-muted-foreground">Você também pode copiar as células da planilha e colar aqui, com os títulos das colunas.</p>
        </div>
        {tooLong && <p role="alert" className="text-sm text-pretty text-destructive">O arquivo é grande demais. Divida em partes com até 200 regras.</p>}
        {result && result.problems.length > 0 && (
          <div role="alert" className="space-y-2 text-sm">
            <p className="font-medium text-pretty text-destructive">Nenhuma regra foi criada. Corrija e tente de novo.</p>
            <ul className="max-h-64 space-y-1 overflow-auto">
              {result.problems.map(({ row, text }, i) => <li key={i} className="text-pretty [overflow-wrap:anywhere]"><span className="font-medium">Linha {row}:</span> {text}.</li>)}
            </ul>
          </div>
        )}
        {result && result.created > 0 && (
          <p role="status" className="text-sm text-pretty">
            {result.created === 1 ? 'Uma regra criada, pausada.' : `${result.created} regras criadas, todas pausadas.`} <Link href="/keywords" className="underline">Revise e ative</Link>.
          </p>
        )}
        <Button type="submit" disabled={pending || !accountId || !rules.trim() || tooLong}>{pending ? 'Importando...' : 'Importar regras'}</Button>
      </form>
    </Card>
  );
}
