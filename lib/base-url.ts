import "server-only";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export type ServiceRuntime = { nodeEnv?: string; vercelEnv?: string; e2eMode?: string };

/**
 * Allows overriding a service's endpoint only for validated loopback origins in non-production
 * or explicit local E2E runs (never in Vercel production and never to arbitrary external hosts).
 */
export function resolveBaseUrl(
  official: string,
  override?: string,
  runtime: ServiceRuntime = {
    nodeEnv: process.env.NODE_ENV,
    vercelEnv: process.env.VERCEL_ENV,
    e2eMode: process.env.SAKHIBIZ_E2E_MODE,
  },
): string | null {
  const value = override?.trim();
  if (!value) return official;

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== "/") {
    return null;
  }
  if (parsed.origin === official) return official;

  const isVercelProduction = runtime.vercelEnv === "production";
  const allowLocalOverride = !isVercelProduction && (runtime.nodeEnv !== "production" || runtime.e2eMode === "1");
  if (allowLocalOverride && (parsed.protocol === "http:" || parsed.protocol === "https:") && LOOPBACK_HOSTS.has(parsed.hostname)) {
    return parsed.origin;
  }
  return null;
}
