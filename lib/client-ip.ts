import "server-only";

const IP_LIKE = /^[0-9a-fA-F:.]{3,45}$/;

type HeaderReader = { get(name: string): string | null };

/**
 * Returns a trustworthy client IP only when running behind Vercel's edge,
 * which overwrites `x-vercel-forwarded-for`. Never trusts arbitrary
 * client-supplied `x-forwarded-for` values.
 */
export function resolveTrustedClientIp(headerStore: HeaderReader, isVercel = process.env.VERCEL === "1"): string | null {
  if (!isVercel) return null;
  const candidate = headerStore.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || headerStore.get("x-real-ip")?.trim();
  return candidate && IP_LIKE.test(candidate) ? candidate : null;
}
