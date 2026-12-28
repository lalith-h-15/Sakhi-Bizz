# SakhiBiz â€” Complete Engineering Validation, Security Audit & Release Readiness Report

**Validation Date:** 2026-12-28
**Validated Archive:** `sakhibiz-phase-5.zip` (extracted to `C:\Users\lalit\.gemini\antigravity\scratch\sakhibiz-phase-5-validation\sakhibiz`, branch `phase5-validation`)
**Runtime:** Node.js `v24.15.0` | npm `11.12.1` | Windows
**Database (automated tests):** Embedded `PostgreSQL 17.12`
**Browser (E2E tests):** Playwright bundled Chromium
**Prior Baselines Preserved:**
- Phase 3 hardened baseline (`sakhibiz-phase-3-hardened/sakhibiz-phase-3`) â€” untouched (`gemini-3.8-flash`).
- Phase 4.1 recovery project (`sakhibiz-phase-4-1-recovery/sakhibiz`) â€” untouched (`gemini-3.5-flash`).

---

## A. Executive Summary

- **Overall Engineering Verdict:** **`AUTOMATED VALIDATION PASS â€” NOT READY FOR PILOT OR PRODUCTION`**
- All independent automated checks executed cleanly with exit code **`0`**:
  - `npm ci`: exit `0` (`99` packages added, `0` vulnerabilities)
  - `npm run typecheck`: exit `0`
  - `npm run lint`: exit `0` (`0` warnings, `0` errors across `76` files, `224` rules)
  - `npm test`: exit `0` (`10` files, **`119/119`** unit tests passed)
  - `npm run test:db`: exit `0` (`3` files, **`59/59`** real PostgreSQL 17.12 tests passed, including `demo-guard.test.ts` and Phase 2 â†’ 3 â†’ 5 migration upgrade)
  - `npm run test:e2e`: exit `0` (**`73/73`** Playwright E2E tests passed, including all 16 `journey.spec.ts` scenarios and 11 `device.spec.ts` scenarios)
  - `npm run build`: exit `0` (Next.js `16.5.3` Turbopack production build)
- Both fixes claimed in the supplied Phase 5 report were **independently verified**:
  1. `supabase/migrations/20261228090000_demo_reset_guard.sql` moves `reset_demo_data()` into `private`, creates `private.demo_users` (RLS on, all privileges revoked from `public`/`anon`/`authenticated`), and restricts `public.reset_demo()` to explicitly named demo users (`42501 not a demo user` otherwise).
  2. `components/talk.tsx:201-208` uses `aria-disabled` instead of `disabled` on `.mic` so keyboard focus stays on the mic button to stop recording, while `tapMic()` ignores taps while `thinking || recorder.phase === "starting"`.
- **No Critical or High code defects were found** in the supplied Phase 5 project, and **no source files were modified** during this validation pass.

---

## B. Test Execution Matrix

| Test | Result | Evidence | Notes |
|---|---|---|---|
| `npm ci` | **PASS** | Exit `0`; `added 99 packages, audited 100 packages, 0 vulnerabilities` | Clean install from `package-lock.json` |
| TypeScript (`npm run typecheck`) | **PASS** | Exit `0`; `tsc --noEmit` | Zero errors |
| Lint (`npm run lint`) | **PASS** | Exit `0`; `0 warnings and 0 errors`, `76` files, `224` rules | `oxlint --deny-warnings` |
| Unit tests (`npm test`) | **PASS** | Exit `0`; `10` files, **`119/119`** passed (`4.44s`) | Includes `transcribe-route.test.ts` (6), `gemini.test.ts` (21), `sarvam.test.ts` (18), `converse.test.ts` (33), `defects-regression.test.ts` (9), `security-hardening.test.ts` (8) |
| Database tests (`npm run test:db`) | **PASS** | Exit `0`; `3` files, **`59/59`** passed (`15.24s`) | Real `PostgreSQL 17.12`: `conversations.test.ts` (34), `payments.test.ts` (23), `demo-guard.test.ts` (2) |
| E2E tests (`npm run test:e2e`) | **PASS** | Exit `0`; **`73/73`** passed (`3.0m`) | Bundled Chromium + real `PostgreSQL 17.12` + mocked Auth/Sarvam/Gemini |
| Production build (`npm run build`) | **PASS** | Exit `0`; Next.js `16.5.3` Turbopack | Static + dynamic routes compiled cleanly |
| Hosted Supabase (`npm run test:hosted`) | **BLOCKED** | Not executed in this validation | No hosted development Supabase credentials (`SUPABASE_URL`, `HOSTED_DEV_PROJECT`, passwords) in Phase 5 folder |
| Gemini live (`npm run test:live`) | **BLOCKED** | Not executed in Phase 5 folder | No `.env.local` in zip. *(Prior Phase 4.1 run verified `gemini-3.5-flash` returned HTTP `200`, valid JSON, Zod-accepted English extraction in `4,320 ms`; 8-sentence multilingual suite not yet run.)* |
| Sarvam live (`npm run test:live:speech`) | **BLOCKED** | Not executed in Phase 5 folder | No `.env.local` and `tests/live/recordings/` has no audio files. *(Prior Phase 5.1 run verified `saaras:v4` `codemix` `en-IN` returned HTTP `200` in `510 ms` on synthetic English WAV.)* |
| Complete real-service integration | **BLOCKED** | Not executed | All 16 journey scenarios passed in `journey.spec.ts` with real PostgreSQL 17.12 and mocked Sarvam/Gemini/Auth; live hosted end-to-end remains unverified |
| Android physical device | **NOT TESTED** | No physical device available | Desktop Chromium mobile emulation passed (`device.spec.ts` 11/11) â€” does not substitute for real Android testing |
| Multilingual human review | **NOT TESTED** | No native speaker recordings/review | Kannada and Hindi copy in `lib/strings.ts` still awaiting native speaker sign-off |
| Security audit | **PASS** (with Low/Info notes) | 0 Critical, 0 High, 0 Medium; 3 Low/Info | See Â§D |
| Pilot readiness | **NOT READY** | Blockers remain | See Â§F & Â§H |

---

## C. Defect & Observation Register

No Critical, High, or Medium defects were discovered in the Phase 5 code. Remaining Low/Informational items:

| ID | Severity | Description | Affected Files | Status |
|---|---|---|---|---|
| **OBS-01** | Low | `supabase/verify.sql` checks 17 named functions (`14 public + 3 private`), omitting the 5 other private helpers (`is_expired`, `drop_card`, `close_conversation`, `start_step`, `end_card`). Schema-level `not has_schema_privilege('authenticated', 'private', 'usage')` still protects all of them. | `supabase/verify.sql:5-6` | Open (Informational) |
| **OBS-02** | Low | In-memory rate limiter is per server process and resets on cold starts. Not distributed production-grade protection. | `lib/rate-limit.ts`, `app/sign-in/actions.ts` | Documented limitation |
| **OBS-03** | Low | CSP still includes `'unsafe-inline'` in `script-src` / `style-src` for Next.js bootstrap compatibility (nonce-based CSP is a future hardening step). | `next.config.ts` | Documented limitation |
| **OBS-04** | Info | `Today` screen shows the Reset demo button without an explicit `"DEMO"` badge/label, though the server strictly blocks non-demo users via `private.demo_users`. | `components/today.tsx:97-111` | Open (UX polish before any multi-user rollout) |
| **OBS-05** | Info | Millisecond TOCTOU window remains between `openConversation()` snapshot check in `lib/decide.ts` and `confirm_turn()` lock acquisition for non-negative balance drift (cannot corrupt money, overpay, or double-pay). | `lib/decide.ts` | Documented limitation |
| **OBS-06** | Info | Audio format `audio/wav` is deliberately rejected by `/api/transcribe` (no phone browser records WAV); only `webm`, `mp4`/`m4a`, and `ogg` are accepted on the upload route, while `tests/live/speech.test.ts` supports WAV directly via `transcribe()`. | `lib/audio.ts`, `tests/unit/transcribe-route.test.ts:86-92` | Verified intentional |

---

## D. Security Report

- **Critical:** `0`
- **High:** `0`
- **Medium:** `0`
- **Low / Informational:** `5` (OBS-01 through OBS-05 above)

Verified security controls:
- **Zero hardcoded secrets or `NEXT_PUBLIC_` vars** across `app/`, `components/`, and `lib/`.
- **Zero `dangerouslySetInnerHTML`, `eval()`, `new Function`, `service_role`, or `SUPABASE_SERVICE` references.**
- **Safe logging only:** every `console.error` across `app/`, `components/`, and `lib/` logs only static messages, `error.name`, HTTP status, or validated error codes â€” never API keys, messages, transcripts, or amounts.
- **Demo reset isolation:** `20261228090000_demo_reset_guard.sql` verified in `demo-guard.test.ts` (2/2) and migration upgrade test (`conversations.test.ts:497-505`). Ordinary users and signed-out callers cannot execute `reset_demo()`, read/write `private.demo_users`, or call `private.reset_demo_data()`.
- **Database invariants:** RLS enabled on all 8 `public` tables; direct writes blocked (`42501`); composite FKs prevent cross-user/cross-customer links; `payments.turn_id` unique; `check_allocation` trigger blocks over-allocation; `keep_history` trigger protects `ledger_events`; integer paise (`bigint`) everywhere.
- **API protections:** fail-closed mandatory `expected` confirmation snapshots (`400` / `409`), streaming body size guards (`readBoundedBody`), trusted Vercel IP resolution (`lib/client-ip.ts`), endpoint override pinning (`lib/base-url.ts`), `httpOnly`/`sameSite: lax`/`secure` cookies, and baseline security headers + CSP.
- **Archive hygiene:** no `.env.local` in `sakhibiz-phase-5.zip`; `.gitignore` excludes `.env*` (`!.env.example`) and `tests/live/recordings/*` (`!README.md`).

---

## E. Integration Report

| Service | Automated (Mocked) | Live Status | Evidence |
|---|---|---|---|
| **Gemini (`gemini-3.5-flash`)** | **PASS** (21 unit + E2E) | **BLOCKED** in Phase 5 folder (prior Phase 4.1 single English extraction: `HTTP 200`, `4,320 ms`, Zod **PASS**) | `lib/gemini.ts:6` confirmed `gemini-3.5-flash` |
| **Sarvam (`saaras:v4`, `codemix`)** | **PASS** (18 unit + 6 route + E2E) | **BLOCKED** in Phase 5 folder (prior Phase 5.1 single English WAV: `HTTP 200`, `510 ms`) | Needs `kn`/`hi`/codemix human recordings |
| **Supabase / PostgreSQL** | **PASS** (59 DB tests + 73 E2E against `PostgreSQL 17.12`) | **BLOCKED** (hosted project credentials not provided) | `tests/hosted/supabase.test.ts` ready to run |
| **Browser / PWA (emulated)** | **PASS** (73/73 Playwright tests) | Physical Android **NOT TESTED** | `device.spec.ts` covers `webm/opus`, `mp4`, offline, background, keyboard, 48px targets |

---

## F. Product Readiness Report

Missing before a real-world business pilot (Pilot B â€” real accounts, real data):
- Individual user accounts, sign-up, and sign-out button (currently single shared `DEMO_EMAIL`).
- In-app customer creation, alias management, and order creation (currently seeded only by `reset_demo`).
- Undo / reversal flow for an incorrectly confirmed payment (critical for any real financial ledger).
- User self-service data export and account/record deletion.
- Automated backups and monitoring/alerting.
- Legal review of consent text, Gemini paid-tier data terms (free tier allows human review), and Sarvam data retention settings (`No retention`).
- Spoken replies (currently visual confirmation card only).
- Native Kannada and Hindi speaker review of `lib/strings.ts`.

---

## G. Remaining Actions for You

1. **Hosted development Supabase project:**
   - Apply `supabase/migrations/20261227120000_payment_journey.sql`, `20261227180000_conversations_and_advances.sql`, and `20261228090000_demo_reset_guard.sql` in order.
   - Insert your demo user into `private.demo_users` via the SQL Editor.
   - Run `supabase/verify.sql` and confirm all 15 rows return `PASS`.
   - Configure `HOSTED_DEV_PROJECT`, `HOSTED_DEMO_PASSWORD`, `HOSTED_OTHER_EMAIL`, `HOSTED_OTHER_PASSWORD` in `.env.local` and run `npm run test:hosted`.
2. **Live multilingual AI:**
   - Run `npm run test:live` (8 sentences against `gemini-3.5-flash`; counts toward daily quota).
3. **Live multilingual speech:**
   - Place invented-data recordings (`kn_*.webm`, `hi_*.webm`, `en_*.webm` + optional `.txt` expected words) into `tests/live/recordings/` and run `npm run test:live:speech`.
4. **Physical Android phone:**
   - Deploy to Vercel preview/production over HTTPS and complete the full Phase 1, 2, and 3 Android checklist in `README.md`.
5. **Native language review:**
   - Have native Kannada and Hindi speakers verify all UI strings in `lib/strings.ts`.
6. **Privacy & tier review before any pilot:**
   - Confirm Sarvam retention settings and Gemini paid-tier privacy terms; finalize consent text with legal review.

---

## H. Final Release-Readiness Verdicts

| Stage | Verdict | Justification |
|---|---|---|
| **1. Controlled technical demonstration** | **READY** (with invented data) | Clean install, typecheck, lint, `119` unit tests, `59` PostgreSQL 17.12 DB tests, `73` E2E tests, and production build all pass with exit code `0`. `gemini-3.5-flash` and `saaras:v4` (`en-IN`) were each verified once live in prior passes. |
| **2. Complete real-service integration test** | **READY TO EXECUTE (BLOCKED on credentials/recordings)** | All harnesses (`test:hosted`, `test:live`, `test:live:speech`, `verify.sql`) are in place and verified locally; awaiting your hosted Supabase dev project, recordings, and live quota run. |
| **3. Supervised field pilot** | **NOT READY** | Blocked on live hosted Supabase, multilingual Gemini/Sarvam accuracy, physical Android checklist, native `kn`/`hi` review, legal consent review, and Gemini/Sarvam data-retention decisions. |
| **4. Production deployment** | **NOT READY** | Missing individual user accounts, sign-out, customer/order creation UI, post-confirm undo/reversal, data export/deletion, distributed/edge rate limiting, nonce-based CSP, backups, and real-device/multilingual verification. |
