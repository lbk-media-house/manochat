import { ImportForm } from '@/components/import-form';
import { NoAccount } from '@/components/no-account';
import { selectedAccount } from '@/lib/accounts';
import { example, MAX_FILE } from '@/lib/rules-csv';

export const dynamic = 'force-dynamic';

export default async function ImportPage() {
  const { list, selected } = await selectedAccount();
  if (!list.length) return <NoAccount />;
  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Importar regras</h1>
        <p className="text-sm text-pretty text-muted-foreground">Cada linha da planilha vira uma regra. Todas entram pausadas, para você revisar antes de ativar.</p>
      </div>
      <ImportForm accounts={list} accountId={selected?.id ?? ''} example={example} maxFile={MAX_FILE} />
    </div>
  );
}
