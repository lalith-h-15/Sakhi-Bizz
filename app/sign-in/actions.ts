"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolveTrustedClientIp } from "@/lib/client-ip";
import { env } from "@/lib/env";
import { OWN_ACCOUNT_COOKIE, publicDemoOn } from "@/lib/public-demo";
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
  await rememberOwnAccount();
  redirect("/");
}

async function rememberOwnAccount() {
  if (!publicDemoOn()) return;
  (await cookies()).set(OWN_ACCOUNT_COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 31_536_000 });
}

/** Ends the session on this phone only. */
export async function signOut(): Promise<void> {
  try {
    const supabase = await supabaseServer();
    await supabase.auth.signOut({ scope: "local" });
    if (publicDemoOn()) (await cookies()).delete(OWN_ACCOUNT_COOKIE);
  } catch {
    console.error("Sign-out failed");
  }
  redirect("/sign-in");
}

export type OtpState = { status: "idle" | "sent" | "wrong" | "unavailable"; email?: string };

const OTP_MAX_PER_WINDOW = 5;

/** Requests a passwordless one-time email code through Supabase Auth. */
export async function sendEmailOtp(_previous: OtpState, form: FormData): Promise<OtpState> {
  const raw = form.get("email");
  if (typeof raw !== "string" || !raw.trim() || raw.length > 200 || !raw.includes("@")) {
    return { status: "wrong" };
  }
  const email = raw.trim().toLowerCase();
  const headerStore = await headers();
  const trustedIp = resolveTrustedClientIp(headerStore);
  const emailBucket = `otp-send:${email}`;
  const ipBucket = trustedIp ? `otp-send-ip:${trustedIp}` : null;

  if (isRateLimited(emailBucket, OTP_MAX_PER_WINDOW) || (ipBucket && isRateLimited(ipBucket, SIGN_IN_IP_MAX_FAILURES))) {
    console.error("OTP send rate limited");
    return { status: "unavailable" };
  }
  recordRateLimitHit(emailBucket, SIGN_IN_WINDOW_MS);
  if (ipBucket) recordRateLimitHit(ipBucket, SIGN_IN_WINDOW_MS);

  try {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.signInWithOtp({ email });
    if (error) {
      console.error("OTP send failed", { code: error.code, status: error.status });
      return { status: "unavailable" };
    }
  } catch {
    return { status: "unavailable" };
  }
  return { status: "sent", email };
}

/** Verifies a passwordless one-time email code through Supabase Auth. */
export async function verifyEmailOtp(_previous: OtpState, form: FormData): Promise<OtpState> {
  const rawEmail = form.get("email");
  const rawToken = form.get("token");
  if (typeof rawEmail !== "string" || !rawEmail.trim() || rawEmail.length > 200) return { status: "wrong" };
  if (typeof rawToken !== "string" || !rawToken.trim() || rawToken.trim().length > 16) return { status: "wrong", email: rawEmail.trim().toLowerCase() };

  const email = rawEmail.trim().toLowerCase();
  const token = rawToken.trim();
  const headerStore = await headers();
  const trustedIp = resolveTrustedClientIp(headerStore);
  const verifyBucket = `otp-verify:${email}`;
  const ipBucket = trustedIp ? `otp-verify-ip:${trustedIp}` : null;

  if (isRateLimited(verifyBucket, SIGN_IN_IP_MAX_FAILURES) || (ipBucket && isRateLimited(ipBucket, SIGN_IN_IP_MAX_FAILURES))) {
    console.error("OTP verify rate limited");
    return { status: "unavailable", email };
  }

  try {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    if (error) {
      recordRateLimitHit(verifyBucket, SIGN_IN_WINDOW_MS);
      if (ipBucket) recordRateLimitHit(ipBucket, SIGN_IN_WINDOW_MS);
      console.error("OTP verify failed", { code: error.code, status: error.status });
      return { status: "wrong", email };
    }
  } catch {
    return { status: "unavailable", email };
  }
  if (ipBucket) clearRateLimit(ipBucket);
  clearRateLimit(verifyBucket);
  await rememberOwnAccount();
  redirect("/");
}
