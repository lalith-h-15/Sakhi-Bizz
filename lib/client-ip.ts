import "server-only";

const IP_LIKE = /^[0-9a-fA-F:.]{3,45}$/;

type HeaderReader = { get(name: string): string | null };

/**
 * Returns a trustworthy client IP only when running behind an edge that sets it itself:
 * Vercel overwrites `x-vercel-forwarded-for`, and Render's edge is Cloudflare, which overwrites
 * `cf-connecting-ip`. Never trusts `x-forwarded-for`, because a visitor can write it.
 */
export function resolveTrustedClientIp(headerStore: HeaderReader, isVercel = process.env.VERCEL === "1", isRender = process.env.RENDER === "true"): string | null {
  if (isRender) {
    const address = headerStore.get("cf-connecting-ip")?.trim();
    return address && IP_LIKE.test(address) ? address : null;
  }
  if (!isVercel) return null;
  const candidate = headerStore.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || headerStore.get("x-real-ip")?.trim();
  return candidate && IP_LIKE.test(candidate) ? candidate : null;
}
