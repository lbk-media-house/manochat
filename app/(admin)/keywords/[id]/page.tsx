import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChartLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
    openingMessage: keywords.openingMessage, openingButton: keywords.openingButton,
    followMessage: keywords.followMessage, followButton: keywords.followButton,
    secondMessage: keywords.secondMessage, secondDelayMin: keywords.secondDelayMin,
    mediaPermalink: igMedia.permalink,
  }).from(keywords)
    .leftJoin(igMedia, and(eq(igMedia.accountId, keywords.accountId), eq(keywords.mediaId, igMedia.id)))
    .where(eq(keywords.id, params.id)).limit(1);
  if (!k) notFound();
  const [accounts, links, people] = await Promise.all([listAccounts(), activeButtons(db, k.id), buttonClicks(k.id)]);
  const buttons = links.map(({ id, title, url }) => ({ id, title, url, people: people.get(id) ?? 0 }));
  const ask = (message: string | null, button: string | null) => message && button ? { message, button } : null;
  const steps = {
    opening: ask(k.openingMessage, k.openingButton), follow: ask(k.followMessage, k.followButton),
    second: k.secondMessage ? { message: k.secondMessage, delayMin: k.secondDelayMin } : null
  };
  const account = accounts.length > 1 && accounts.find(a => a.id === k.accountId);
  const update = updateKeyword.bind(null, k.id);
  return (
    <div className="space-y-4">
      <div className="flex max-w-2xl flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-xl font-semibold break-words">Editar: {k.primaryTerm}</h1>
        <Button nativeButton={false} variant="outline" size="sm" render={<Link href={`/keywords/${k.id}/results`} />}><ChartLine /> Ver resultados</Button>
      </div>
      {account && <p className="text-sm text-muted-foreground">Regra de @{account.igUsername}</p>}
      <KeywordForm canWait={process.env.MANOCHAT_MODE === 'live'} accountId={k.accountId} initial={{ ...k, buttons, ...steps }} onSubmit={update} onResolveMedia={resolveMedia} />
    </div>
  );
}
