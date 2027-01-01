import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { env } from "./env";
import { currentUserId } from "./supabase/server";

// The public sample. A visitor who is not signed in can look at the one practice account that the owner of the
// database has named as a demo account. The server signs in to it and keeps that session to itself: no token or
// cookie of that account ever reaches a browser, so a visitor cannot use it against the database directly.
// It is off unless DEMO_PASSWORD is set.

/** Everything a visitor's request may run. Every function here is declared `stable` in the database, so it cannot write. */
export const VISITOR_READS: ReadonlySet<string> = new Set([
  "audit_trail", "batch_context", "business_analytics", "business_report", "catalogue", "customer_detail", "customer_list",
  "document_file", "entry_detail", "entry_history", "match_context", "my_passports", "my_profile", "my_role", "my_shares",
  "open_conversation", "passport", "payment_book", "recent_entries", "statement_book", "today_summary",
]);

/** Kept on a phone where somebody signed in, so that an ended session leads to sign-in and not to the sample. */
export const OWN_ACCOUNT_COOKIE = "sakhibiz-own";

export const publicDemoOn = (): boolean => !!process.env.DEMO_PASSWORD?.trim() && !!process.env.DEMO_EMAIL?.trim();

/** Not signed in, while the public sample is switched on. Such a request can only read that sample. */
export async function isVisitor(): Promise<boolean> {
  if (!publicDemoOn() || (await currentUserId())) return false;
  return !(await cookies()).has(OWN_ACCOUNT_COOKIE);
}

const RETRY_MS = 60_000;
let session: Promise<{ client: SupabaseClient; until: number } | null> | null = null;

async function signInToSample(): Promise<{ client: SupabaseClient; until: number } | null> {
  const client = createClient(env("SUPABASE_URL"), env("SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email: env("DEMO_EMAIL"), password: process.env.DEMO_PASSWORD!.trim() });
  if (error || !data.session) {
    console.error("Public sample sign-in failed", { code: error?.code, status: error?.status });
    return null;
  }
  // Only an account that the database itself lists as a demo account is ever shown to strangers.
  const profile = await client.rpc("my_profile");
  if (profile.error || (profile.data as { canClear?: unknown } | null)?.canClear !== true) {
    console.error("Public sample refused: DEMO_EMAIL is not a demo account in private.demo_users");
    return null;
  }
  return { client, until: Date.now() + Math.max(60, (data.session.expires_in ?? 3600) - 120) * 1000 };
}

/** The server's own session on the sample account, or null when it cannot be had. */
export async function sampleClient(): Promise<SupabaseClient | null> {
  if (session) {
    const current = await session;
    if (!current) return null;
    if (current.until > Date.now()) return current.client;
  }
  session = signInToSample().catch(() => null);
  const next = await session;
  // A failure is remembered for a minute, so that a wrong password does not hammer the sign-in service.
  if (!next) {
    const failed = session;
    setTimeout(() => { if (session === failed) session = null; }, RETRY_MS).unref?.();
  }
  return next?.client ?? null;
}

export function forgetSampleForTest() {
  session = null;
}
