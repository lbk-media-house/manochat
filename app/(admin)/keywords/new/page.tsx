import { KeywordForm } from '@/components/keyword-form';
import { NoAccount } from '@/components/no-account';
import { selectedAccount } from '@/lib/accounts';
import { createKeyword, resolveMedia } from '../actions';

export const dynamic = 'force-dynamic';

export default async function NewKeywordPage() {
  const { list, selected } = await selectedAccount();
  if (!list.length) return <NoAccount />;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Nova palavra-chave</h1>
      <KeywordForm canWait={process.env.MANOCHAT_MODE === 'live'} accounts={list} accountId={selected?.id ?? ''} onSubmit={createKeyword} onResolveMedia={resolveMedia} />
    </div>
  );
}
