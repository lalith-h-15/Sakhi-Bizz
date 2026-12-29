/** How long the free server may take to wake up. */
const PATIENCE_MS = 45_000;
const PAUSE_MS = 3_000;

/**
 * The hosting service puts the app to sleep when nobody uses it. While the app wakes up, the host may answer with a
 * page of its own. The app always answers with JSON, so nothing has reached it yet, and asking again is safe.
 */
export async function patientFetch(url: string, init: RequestInit, timeoutMs: number): Promise<{ response: Response; body: unknown }> {
  const giveUpAt = performance.now() + PATIENCE_MS;
  for (;;) {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    const body: unknown = await response.json().catch(() => null);
    const waking = body === null && [502, 503, 504].includes(response.status);
    if (!waking || performance.now() + PAUSE_MS > giveUpAt) return { response, body };
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
}
