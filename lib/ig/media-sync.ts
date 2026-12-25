import { extractShortcode } from './shortcode';

export interface ParsedMedia {
  id: string;
  permalink: string;
  shortcode: string;
  mediaType: string | null;
  caption: string | null;
  postedAt: Date | null;
  likes: number | null;
  comments: number | null;
}

interface MediaPage {
  items: ParsedMedia[];
  nextUrl: string | null;
}

const count = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : null;

export function parseMediaPage(json: unknown): MediaPage {
  const body = (json ?? {}) as { data?: unknown; paging?: { next?: unknown } };
  const rows = Array.isArray(body.data) ? body.data : [];

  const items: ParsedMedia[] = [];
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue;
    const r = row as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id : null;
    const permalink = typeof r.permalink === 'string' ? r.permalink : null;
    if (!id || !permalink) continue;

    const shortcode = extractShortcode(permalink);
    if (!shortcode) continue;

    const timestamp = typeof r.timestamp === 'string' ? new Date(r.timestamp) : null;
    items.push({
      id,
      permalink,
      shortcode,
      mediaType: typeof r.media_type === 'string' ? r.media_type : null,
      caption: typeof r.caption === 'string' ? r.caption : null,
      postedAt: timestamp && !Number.isNaN(timestamp.getTime()) ? timestamp : null,
      likes: count(r.like_count),
      comments: count(r.comments_count)
    });
  }

  const next = body.paging?.next;
  return { items, nextUrl: typeof next === 'string' ? next : null };
}
