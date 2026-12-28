import "server-only";

type Bucket = { count: number; resetAt: number };

const MAX_BUCKETS = 1_000;
const buckets = new Map<string, Bucket>();

function prune(now: number) {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  if (buckets.size >= MAX_BUCKETS) {
    const oldest = buckets.keys().next().value;
    if (oldest !== undefined) buckets.delete(oldest);
  }
}

/**
 * Simple in-memory fixed-window limiter for single-instance protection.
 * Limitation: counters are per server process and reset on cold starts.
 */
export function checkRateLimit(key: string, limit: number, windowMs: number, now = Date.now()): { ok: true } | { ok: false; retryAfterSeconds: number } {
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    prune(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }
  if (existing.count >= limit) {
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  existing.count += 1;
  return { ok: true };
}

export function isRateLimited(key: string, limit: number, now = Date.now()): boolean {
  const existing = buckets.get(key);
  if (!existing) return false;
  if (existing.resetAt <= now) {
    buckets.delete(key);
    return false;
  }
  return existing.count >= limit;
}

export function recordRateLimitHit(key: string, windowMs: number, now = Date.now()): void {
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    prune(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  existing.count += 1;
}

export function clearRateLimit(key: string): void {
  buckets.delete(key);
}

export function resetRateLimitsForTest() {
  buckets.clear();
}
