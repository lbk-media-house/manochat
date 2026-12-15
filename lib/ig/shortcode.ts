export function extractShortcode(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const fromUrl = trimmed.match(/^https:\/\/(?:(?:www|m)\.)?instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  if (fromUrl) return fromUrl[1];

  if (/^[A-Za-z0-9_-]{5,}$/.test(trimmed)) return trimmed;

  return null;
}
