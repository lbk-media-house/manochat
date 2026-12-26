/** Corpo em texto, ou null se passar do limite. A leitura para assim que o limite é atingido. */
export async function readBody(req: Request, max: number) {
  if (Number(req.headers.get('content-length')) > max) return null;
  const reader = req.body?.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    if ((total += part.value.byteLength) > max) {
      await reader!.cancel();
      return null;
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks).toString('utf8');
}
