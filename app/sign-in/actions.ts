"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolveTrustedClientIp } from "@/lib/client-ip";
import { env } from "@/lib/env";
import { isRateLimited, recordRateLimitHit, clearRateLimit } from "@/lib/rate-limit";
import { supabaseServer } from "@/lib/supabase/server";

export type SignInState = { error: "wrong" | "unavailable" | null };

const SIGN_IN_IP_MAX_FAILURES = 10;
// High abuse circuit-breaker for the shared demo account so a handful of bad attempts
// cannot lock out all legitimate users. True shared-account brute-force protection
// requires per-user accounts plus edge/WAF rate limiting or a challenge (e.g., Turnstile).
const SIGN_IN_ACCOUNT_MAX_FAILURES = 100;
const SIGN_IN_WINDOW_MS = 15 * 60_000;

export async function signIn(_previous: SignInState, form: FormData): Promise<SignInState> {
  const password = form.get("password");
  if (typeof password !== "string" || !password || password.length > 200) return { error: "wrong" };

  // Without an email it is the account named in DEMO_EMAIL, so the demo needs only a password.
  const typed = form.get("email");
  if (typeof typed === "string" && typed.length > 200) return { error: "wrong" };
  let email: string;
  try {
    email = ((typeof typed === "string" && typed.trim()) || env("DEMO_EMAIL")).trim().toLowerCase();
  } catch {
    return { error: "unavailable" };
  }

  const headerStore = await headers();
  const trustedIp = resolveTrustedClientIp(headerStore);
  const accountBucket = `sign-in-account:${email}`;
  const ipBucket = trustedIp ? `sign-in-ip:${trustedIp}` : null;

  // Enforce trusted per-IP throttle and high global circuit-breaker before calling Supabase.
  // Limitation: in-memory counters are per server instance and reset on cold starts.
  if (isRateLimited(accountBucket, SIGN_IN_ACCOUNT_MAX_FAILURES) || (ipBucket && isRateLimited(ipBucket, SIGN_IN_IP_MAX_FAILURES))) {
    console.error("Sign-in rate limited");
    return { error: "unavailable" };
  }

  try {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      if (error.status === 400 && (!error.code || error.code === "invalid_credentials")) {
        recordRateLimitHit(accountBucket, SIGN_IN_WINDOW_MS);
        if (ipBucket) recordRateLimitHit(ipBucket, SIGN_IN_WINDOW_MS);
        return { error: "wrong" };
      }
      // Such as email_not_confirmed, which would otherwise look like a wrong password.
      console.error("Sign-in failed", { code: error.code, status: error.status });
      return { error: "unavailable" };
    }
  } catch {
    return { error: "unavailable" };
  }
  // Reset only the caller's own trusted IP failure counter; never reset the global account bucket.
  if (ipBucket) clearRateLimit(ipBucket);
  redirect("/");
}

/** Ends the session on this phone only. */
export async function signOut(): Promise<void> {
  try {
    const supabase = await supabaseServer();
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    console.error("Sign-out failed");
  }
  redirect("/sign-in");
}
