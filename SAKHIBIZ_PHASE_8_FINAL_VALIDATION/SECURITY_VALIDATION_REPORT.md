# SakhiBiz â€” Phase 8: Security Validation Report

**Verdict:** **PASS** *(for certified development baseline, with documented non-production limitations below)*

---

## 1. Controls Verified by Code Inspection & Automated Suites

| Control | Evidence | Status |
|---|---|---|
| Authentication enforcement | `app/api/transcribe/route.ts:19-20`, `tests/e2e/security.spec.ts`, `tests/hosted/supabase.test.ts` | **PASS** |
| Supabase RLS & cross-user isolation | `tests/hosted/supabase.test.ts` (11/11 PASS) + `tests/db/` (83/83 PASS) | **PASS** |
| Direct table write blocking | `42501`/`55000` on all 10 tables/views on hosted Supabase | **PASS** |
| Private schema isolation | `private.reset_demo_data` hidden (`PGRST202`/`PGRST106`) | **PASS** |
| Demo reset guard | `other` denied `reset_demo()` with `42501` | **PASS** |
| Request body size limits | `readBoundedBody(request, MAX_REQUEST_BYTES)` in `app/api/transcribe/route.ts:26-27` (`413`) + `tests/e2e/security.spec.ts` | **PASS** |
| Confirm/reversal snapshot & auth | `lib/decide.ts`, `tests/unit/reversal-route.test.ts` (15/15 PASS), `tests/hosted/supabase.test.ts` | **PASS** |
| Idempotency & concurrency | 8Ã— concurrent confirm (1 `confirmed`, 7 `already_confirmed`), 5Ã— reverse (1 `reversed`), 2Ã— full-balance confirm (1 `confirmed`, 1 `over_balance`) | **PASS** |
| Safe error logging | Routes log `{ name: error.name }` only; `lib/sarvam.ts` & `lib/gemini.ts` never log user text or keys | **PASS** |
| Endpoint override restriction | `resolveSarvamBaseUrl()` / `resolveBaseUrl()` reject arbitrary prod overrides | **PASS** |
| Client-bundle secret scan | 16 files in `.next/static` scanned for 9 key patterns + actual runtime env values â†’ **`0` hits** | **PASS** |
| Log secret scan | 10 files in `SAKHIBIZ_PHASE_8_FINAL_VALIDATION/logs/` â†’ **`0` hits** | **PASS** |
| `.env.local` Git protection | `.gitignore:5:.env*` | **PASS** |

## 2. Documented Non-Production Limitations

1. **In-memory rate limiting (`lib/rate-limit.ts`):** Bounded (`MAX_BUCKETS = 1_000`) with expiry pruning and `Retry-After` headers, but counters are per server process and reset on cold starts. Not distributed across serverless instances.
2. **CSP `'unsafe-inline'` (`next.config.ts:7-8`):** Required for Next.js App Router inline bootstrap scripts and style attributes. Per-request nonce migration is recommended before production.
3. **Shared demo account circuit-breaker (`app/sign-in/actions.ts:16`):** Uses 10 failures/15m per trusted IP and 100 failures/15m global account cap. True brute-force/DoS protection requires per-user accounts plus edge/WAF rate limiting or a challenge (e.g., Turnstile).
4. **External live-provider quotas:** Gemini free-tier `429`/`503` failures observed during Phase 8 (`test:live` & `test:live:phase6`).
