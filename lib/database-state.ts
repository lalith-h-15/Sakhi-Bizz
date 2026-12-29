import "server-only";
import { env } from "./env";

/** "old" means that the newest file in supabase/migrations was not run yet. */
export type DatabaseState = "ready" | "old" | "unreachable";

const KEEP_MS = 60_000;
let last: { at: number; state: DatabaseState } | null = null;

/**
 * Asks for the newest table as a visitor who is not signed in. The database has to refuse that, and the kind of
 * refusal tells whether the table exists. No record is read. The answer is kept for a minute, whoever asks.
 */
export async function databaseState(now = Date.now()): Promise<DatabaseState> {
  if (last && now - last.at < KEEP_MS) return last.state;
  const state = await ask();
  last = { at: now, state };
  return state;
}

async function ask(): Promise<DatabaseState> {
  try {
    const response = await fetch(new URL("/rest/v1/statement_rows?select=id&limit=1", env("SUPABASE_URL")), {
      headers: { apikey: env("SUPABASE_PUBLISHABLE_KEY") },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    const body: unknown = await response.json().catch(() => null);
    const code = body && typeof body === "object" && "code" in body ? body.code : null;
    // 42501: it exists, and is closed. The other two: there is no such table.
    if (code === "42501") return "ready";
    return code === "PGRST205" || code === "42P01" ? "old" : "unreachable";
  } catch {
    return "unreachable";
  }
}

export function forgetDatabaseStateForTest() {
  last = null;
}
