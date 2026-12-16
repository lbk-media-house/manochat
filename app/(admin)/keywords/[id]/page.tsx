import { notFound } from 'next/navigation';
import { db, keywords, igMedia } from '@/lib/db';
import { eq } from 'drizzle-orm';
import { KeywordForm } from '@/components/keyword-form';
import { updateKeyword, resolveMedia } from '../actions';

export const dynamic = 'force-dynamic';

export default async function EditKeywordPage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const params = await paramsPromise;
  const [k] = await db.select({
    id: keywords.id,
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
    .leftJoin(igMedia, eq(keywords.mediaId, igMedia.id))
    .where(eq(keywords.id, params.id)).limit(1);
  if (!k) notFound();
  const update = updateKeyword.bind(null, k.id);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Editar: {k.primaryTerm}</h1>
      <KeywordForm initial={k} onSubmit={update} onResolveMedia={resolveMedia} />
    </div>
  );
}
