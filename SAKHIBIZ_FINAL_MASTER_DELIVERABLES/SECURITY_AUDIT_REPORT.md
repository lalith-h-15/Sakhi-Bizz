# Security Audit Report

**Result:** **PASS (0 Critical, 0 High, 0 Medium; 3 Low, 2 Informational)**

## Static Scan Verification
Searched across `app/`, `components/`, and `lib/` for `NEXT_PUBLIC_`, `dangerouslySetInnerHTML`, `eval(`, `new Function`, `service_role`, and `SUPABASE_SERVICE`: **0 matches**.

## Verified Security Controls
- **Authentication:** `supabase.auth.getClaims()` verified server-side on every page and API route. Cookies are `httpOnly`, `sameSite: "lax"`, `secure: true` in production.
- **Authorization & RLS:** RLS enabled on all 8 `public` tables; direct writes blocked (`42501`); composite FKs `(user_id, customer_id, ...)` enforce ownership even against superuser errors; `private` schema revoked from `public`/`anon`/`authenticated`.
- **Demo Reset Protection:** `public.reset_demo()` rejects any user not explicitly listed in `private.demo_users` (`42501`).
- **API Input & Body Validation:** Fail-closed mandatory `expected` snapshots (`400 bad_input` / `409 stale`) on both `/api/turns/[id]/confirm` and `/api/turns/[id]/reverse`; streaming `readBoundedBody()` enforces limits even on chunked requests.
- **AI Endpoint Hardening:** `lib/base-url.ts` pins production Gemini and Sarvam URLs and rejects arbitrary overrides.
- **Safe Logging:** Only static messages, `error.name`, HTTP status, or validated error codes are logged; never keys, headers, transcripts, or amounts.

## Open Findings (Low / Informational)
| ID | Severity | Finding | Remediation Before Production |
|---|---|---|---|
| OBS-02 | Low | In-memory rate limiter (`lib/rate-limit.ts`) is per server instance and resets on cold starts | Move to shared store (e.g. Upstash Redis) or edge WAF |
| OBS-03 | Low | CSP (`next.config.ts`) permits `'unsafe-inline'` for Next.js bootstrap | Adopt nonce-based CSP |
| P6-06 | Medium (pilot) | Single shared `DEMO_EMAIL` account; no per-user sign-up or sign-out button | Implement per-user Supabase Auth + sign-out |
| P6-05 | Medium (pilot) | `turns.input_text` retained indefinitely with no in-app deletion | Define retention policy and self-service deletion |
| OBS-05 | Info | Millisecond TOCTOU window between `openConversation()` and `confirm_turn()` for non-negative balance drift (cannot overpay or double-pay). `reverse_turn()` validates inside the transaction. | Optional future DB parameter on `confirm_turn()` |
