const windows = new Map<string, { start: number; count: number }>();
let sweptAt = 0;

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const w = windows.get(key);
  if (!w || now - w.start >= windowMs) {
    windows.set(key, { start: now, count: 1 });
    // Uma varredura por janela. Com muitos IPs, percorrer tudo a cada pedido custaria mais que o pedido.
    if (windows.size > 10_000 && now - sweptAt >= windowMs) {
      sweptAt = now;
      for (const [k, v] of windows) if (now - v.start >= windowMs) windows.delete(k);
    }
    return true;
  }
  return ++w.count <= limit;
}
