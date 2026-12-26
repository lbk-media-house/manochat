export function extractUrl(text: string | null | undefined): { url: string; display: string } | null {
  if (!text) return null;
  const m = text.match(/https?:\/\/[^\s)]+/);
  if (!m) return null;
  const url = /^https?:\/\/\S+$/.test(text) ? text : m[0].replace(/[.,;:!?]+$/, '');
  try {
    const u = new URL(url);
    const path = u.pathname === '/' ? '' : u.pathname;
    const display = (u.host.replace(/^www\./, '') + path).slice(0, 40);
    return { url, display };
  } catch {
    return { url, display: url.slice(0, 40) };
  }
}
