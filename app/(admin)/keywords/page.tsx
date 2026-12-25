import Link from 'next/link';
import { accounts, db, keywords, igMedia } from '@/lib/db';
import { selectedAccount } from '@/lib/accounts';
import { and, desc, eq } from 'drizzle-orm';
import { KeyRound, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { KeywordsTable, type KeywordRow } from './keywords-table';

export const dynamic = 'force-dynamic';

export default async function KeywordsPage() {
  const { selected, showAccount } = await selectedAccount();
  const rows = await db.select({
    account: accounts.igUsername,
    id: keywords.id,
    primaryTerm: keywords.primaryTerm,
    variations: keywords.variations,
    dmMessage: keywords.dmMessage,
    timesSent: keywords.timesSent,
    lastSentAt: keywords.lastSentAt,
    isActive: keywords.isActive,
    mediaPermalink: igMedia.permalink,
    mediaShortcode: igMedia.shortcode,
  }).from(keywords)
    .innerJoin(accounts, eq(accounts.id, keywords.accountId))
    .leftJoin(igMedia, and(eq(igMedia.accountId, keywords.accountId), eq(keywords.mediaId, igMedia.id)))
    .where(selected ? eq(keywords.accountId, selected.id) : undefined)
    .orderBy(desc(keywords.timesSent));
  const serialized: KeywordRow[] = rows.map((r) => ({
    id: r.id,
    account: r.account,
    primaryTerm: r.primaryTerm,
    variations: r.variations,
    dmMessage: r.dmMessage,
    timesSent: r.timesSent,
    lastSentAt: r.lastSentAt ? r.lastSentAt.toISOString() : null,
    isActive: r.isActive,
    mediaPermalink: r.mediaPermalink,
    mediaShortcode: r.mediaShortcode,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-y-3">
        <h1 className="text-xl font-semibold flex items-center gap-2"><KeyRound className="w-5 h-5 text-muted-foreground" /> Palavras-chave</h1>
        <Button nativeButton={false} render={<Link href="/keywords/new" />} size="sm"><Plus /> Nova palavra</Button>
      </div>
      <KeywordsTable rows={serialized} showAccount={showAccount} />
    </div>
  );
}
