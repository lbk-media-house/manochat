import { notFound } from 'next/navigation';
import { db, keywords, igMedia } from '@/lib/db';
import { listAccounts } from '@/lib/accounts';
import { activeButtons, buttonClicks } from '@/lib/links';
import { and, eq } from 'drizzle-orm';
import { KeywordForm } from '@/components/keyword-form';
import { updateKeyword, resolveMedia } from '../actions';

export const dynamic = 'force-dynamic';

export default async function EditKeywordPage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const params = await paramsPromise;
  const [k] = await db.select({
    id: keywords.id,
    accountId: keywords.accountId,
    primaryTerm: keywords.primaryTerm,
    variations: keywords.variations,
    dmMessage: keywords.dmMessage,
    replyText: keywords.replyText,
    isActive: keywords.isActive,
    fuzzyEnabled: keywords.fuzzyEnabled,
    intentMode: keywords.intentMode,
    mediaId: keywords.mediaId,
    mediaPermalink: igMedia.permalink,
  }).from(keywords)
    .leftJoin(igMedia, and(eq(igMedia.accountId, keywords.accountId), eq(keywords.mediaId, igMedia.id)))
    .where(eq(keywords.id, params.id)).limit(1);
  if (!k) notFound();
  const [accounts, links, people] = await Promise.all([listAccounts(), activeButtons(db, k.id), buttonClicks(k.id)]);
  const buttons = links.map(({ id, title, url }) => ({ id, title, url, people: people.get(id) ?? 0 }));
  const account = accounts.length > 1 && accounts.find(a => a.id === k.accountId);
  const update = updateKeyword.bind(null, k.id);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Editar: {k.primaryTerm}</h1>
      {account && <p className="text-sm text-muted-foreground">Regra de @{account.igUsername}</p>}
      <KeywordForm accountId={k.accountId} initial={{ ...k, buttons }} onSubmit={update} onResolveMedia={resolveMedia} />
    </div>
  );
}
