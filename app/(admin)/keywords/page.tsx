import Link from 'next/link';
import { accounts, db, keywords, igMedia } from '@/lib/db';
import { selectedAccount } from '@/lib/accounts';
import { ruleClicks } from '@/lib/links';
import { and, desc, eq, sql } from 'drizzle-orm';
import { FileUp, KeyRound, Plus } from 'lucide-react';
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
    button: sql<string | null>`(select url from links where links.keyword_id = ${keywords.id} and links.position = 0 limit 1)`,
    lastSentAt: keywords.lastSentAt,
    isActive: keywords.isActive,
    mediaId: keywords.mediaId,
    mediaPermalink: igMedia.permalink,
    mediaShortcode: igMedia.shortcode,
  }).from(keywords)
    .innerJoin(accounts, eq(accounts.id, keywords.accountId))
    .leftJoin(igMedia, and(eq(igMedia.accountId, keywords.accountId), eq(keywords.mediaId, igMedia.id)))
    .where(selected ? eq(keywords.accountId, selected.id) : undefined)
    .orderBy(desc(keywords.timesSent));
  const clicks = await ruleClicks(selected?.id);
  const serialized: KeywordRow[] = rows.map((r) => ({
    id: r.id,
    account: r.account,
    primaryTerm: r.primaryTerm,
    variations: r.variations,
    dmMessage: r.dmMessage,
    timesSent: r.timesSent,
    button: r.button,
    clicks: clicks.get(r.id) ?? null,
    lastSentAt: r.lastSentAt ? r.lastSentAt.toISOString() : null,
    isActive: r.isActive,
    mediaId: r.mediaId,
    mediaPermalink: r.mediaPermalink,
    mediaShortcode: r.mediaShortcode,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-y-3">
        <h1 className="text-xl font-semibold flex items-center gap-2"><KeyRound className="w-5 h-5 text-muted-foreground" /> Palavras-chave</h1>
        <div className="flex flex-wrap gap-2">
          <Button nativeButton={false} render={<Link href="/keywords/import" />} size="sm" variant="outline"><FileUp /> Importar planilha</Button>
          <Button nativeButton={false} render={<Link href="/keywords/new" />} size="sm"><Plus /> Nova palavra</Button>
        </div>
      </div>
      <KeywordsTable rows={serialized} showAccount={showAccount} />
    </div>
  );
}
