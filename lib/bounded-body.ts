/** Reads at most `limit` bytes, enforcing size even when Content-Length is absent (chunked transfer). */
export async function readBoundedBody(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader !== null) {
    const parsed = Number(lengthHeader);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > limit) return null;
  }
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(new ArrayBuffer(0));
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}
