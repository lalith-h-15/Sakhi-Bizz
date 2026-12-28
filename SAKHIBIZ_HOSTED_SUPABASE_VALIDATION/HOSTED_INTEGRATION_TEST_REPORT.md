# SakhiBiz â€” Phase 7: Hosted Supabase Integration Test Report

**Timestamp:** 2026-12-28T14:18:40+05:30
**Project Directory:** `C:\Users\lalit\.gemini\antigravity\scratch\sakhibiz-final-certification\sakhibiz`
**Branch:** `final-certification`
**Command:** `npm run test:hosted` (`vitest run --config vitest.hosted.config.mts`)
**Exit Code:** `0`
**Duration:** `24.65s` (tests `24,325 ms`)

> No passwords, API keys, access tokens, URLs, or project references are included in this report or its logs.

---

## 1. Final Verdict

**HOSTED INTEGRATION: PASS**

All **11/11** hosted Supabase integration tests connected to the real configured Supabase development project and passed with exit code `0`.

---

## 2. Test Execution Summary

| Metric | Result |
|---|---|
| Test files | `1 passed (1)` |
| Total tests discovered | `11` |
| Tests passed | `11` |
| Tests failed | `0` |
| Tests skipped | `0` |
| Exit code | `0` |
| Hosted Supabase connectivity | **PASS** (real HTTPS API calls over network) |
| Previous schema verification (`supabase/verify.sql`) | **17/17 PASS** *(reported by user prior to this run)* |
| Local embedded PostgreSQL suite (`npm run test:db`) | **83/83 PASS** *(separate prior baseline â€” distinct from this hosted run)* |

*(An initial sandboxed attempt failed immediately at `Sign-in failed (0)` due to sandbox offline isolation; the suite was then executed with network access and passed 11/11 in 24.65s.)*

---

## 3. Individual Test Results (`tests/hosted/supabase.test.ts`)

Vitest's default reporter printed explicit timing lines for the 9 tests taking â‰¥ 300 ms and passed the remaining 2 fast tests within the `11 passed (11)` total:

| # | Test | Area Verified | Result | Duration |
|---|---|---|---|---|
| 1 | `refuses a wrong password` | Supabase Auth rejection (`invalid_credentials`) | **PASS** | < 300 ms |
| 2 | `shows a signed-out visitor nothing` | Anon access blocked on all 10 tables/views & 4 RPCs | **PASS** | `4,338 ms` |
| 3 | `shows each user only their own rows` | RLS isolation between `demo` and `other` users | **PASS** | `1,838 ms` |
| 4 | `lets nobody write to a table directly` | Direct `INSERT`/`UPDATE`/`DELETE` denied (`42501` / `55000`) | **PASS** | `4,939 ms` |
| 5 | `refuses another user's card` | Cross-user `confirm_turn` / `propose_payment` return `not_found`; balance unchanged | **PASS** | `1,063 ms` |
| 6 | `keeps her conversation and the private functions to herself` | Conversation RLS + `private.reset_demo_data` hidden (`PGRST202` / `PGRST106`) | **PASS** | `2,496 ms` |
| 7 | `refuses the demo reset to a user who is not a demo user` | `other.rpc("reset_demo")` denied with `42501` | **PASS** | < 300 ms |
| 8 | `takes an entry back once, and keeps the original and the reason` | `reverse_turn` auth, stale check, 5Ã— concurrency (1 `reversed`), `voided_at` & `ledger_events` audit kept | **PASS** | `2,843 ms` |
| 9 | `saves one card once, however many requests confirm it` | 8Ã— concurrent `confirm_turn` â†’ 1 `confirmed`, 7 `already_confirmed` (idempotency) | **PASS** | `1,293 ms` |
| 10 | `does not let two payments use the same balance` | 2Ã— concurrent full-balance payments â†’ 1 `confirmed`, 1 `over_balance` | **PASS** | `1,205 ms` |
| 11 | `refuses more than is owed, nothing, and parts of a paisa` | `over_balance`, `bad_amount` (0), fractional paisa (`22P02`) rejected | **PASS** | `1,050 ms` |

---

## 4. Category Verification Summary

| Category | Hosted Result | Evidence |
|---|---|---|
| Actual hosted Supabase connectivity | **PASS** | Real HTTPS auth + PostgREST + RPC round-trips over 24.65s |
| Authentication | **PASS** | Both real test users signed in; wrong password returned `invalid_credentials` |
| Database read/write via RPC | **PASS** | `reset_demo`, `payment_book`, `propose_payment`, `confirm_turn`, `saved_entry`, `reverse_turn`, `ask_question`, `open_conversation`, `cancel_conversation` |
| Direct write blocking | **PASS** | All 10 tables/views rejected direct `INSERT`/`DELETE`; `payments` & `ledger_events` rejected direct `UPDATE` |
| RLS & user isolation | **PASS** | `other` saw 0 rows of `demo`, received `not_found` on `demo`'s cards and reversals, and saw no open conversation |
| Private schema exposure | **PASS** | `reset_demo_data` returned `PGRST202` on `public` and `PGRST106` on `private` |
| Demo reset authorization | **PASS** | `demo` succeeded in `beforeAll`, test 10, and `afterAll`; `other` received `42501` and was never reset |
| Payment, reversal & allocation integrity | **PASS** | Over-balance, zero, and fractional paise rejected; reversal kept original payment (`voided_at`) and `reversed` audit event |
| Concurrency & idempotency | **PASS** | 8Ã— confirm â†’ 1 `confirmed` + 7 `already_confirmed`; 5Ã— reverse â†’ 1 `reversed`; 2Ã— full-balance confirm â†’ 1 `confirmed` + 1 `over_balance` |
| Failures / unexpected errors | **None** | 0 failed, 0 skipped, clean `afterAll` reset of `demo` data |

---

## 5. Distinction: Hosted vs. Local vs. Still Untested

| Layer | Status | Scope |
|---|---|---|
| Hosted Supabase schema (`supabase/verify.sql`) | **17/17 PASS** *(user-executed)* | All 4 migrations + `private.demo_users` on real dev project |
| Hosted Supabase integration (`npm run test:hosted`) | **11/11 PASS** *(this run)* | Real auth, RLS, RPCs, concurrency, reversals, idempotency |
| Local embedded PostgreSQL (`npm run test:db`) | **83/83 PASS** *(prior baseline)* | Broader DB edge cases (fresh + upgrade) on local PG 17.12 |
| Unit + E2E (`npm test`, `npm run test:e2e`) | **145/145 + 108/108 PASS** *(prior baseline; 1 transient crash rerun)* | Mocked services |
| Live Gemini (`gemini-3.5-flash`) | **Previously PASS (single synthetic test)** | Full 10-sentence multilingual suite (`test:live:phase6`) **NOT TESTED** |
| Live Sarvam (`saaras:v4`) | **Previously PASS (single synthetic English test)** | Human Kannada / Hindi / code-mix speech **NOT TESTED** |
| Physical Android PWA & mic testing | **NOT TESTED** | Not possible from desktop headless environment |
| Production hosting / Vercel / WAF / distributed rate limiting | **NOT TESTED** | Development project only; in-memory rate limits remain non-distributed |

---

## 6. Readiness Assessment

- **Controlled technical demonstration:** **READY** (with real hosted Supabase dev DB verified).
- **Supervised field pilot:** **NOT YET READY** â€” SakhiBiz has progressed substantially by verifying the hosted Supabase layer end-to-end, but remains blocked from pilot readiness by:
  1. Unverified real-device Android PWA / microphone testing.
  2. Unverified human Kannada, Hindi, and code-mixed speech accuracy end-to-end with live Sarvam + Gemini.
  3. Non-distributed in-memory rate limiting and lack of production deployment / monitoring / backup verification.
- **Production deployment:** **NOT READY**.

---

## 7. Integrity & Preservation Confirmation

- Application source code modified: **NONE**
- Migrations or DB functions modified: **NONE**
- Existing test files modified: **NONE**
- `other` test user data modified or reset: **NO**
- Credentials or secrets exposed: **NONE**
- `.env.local` remains Git-ignored (`.gitignore:5:.env*`).
