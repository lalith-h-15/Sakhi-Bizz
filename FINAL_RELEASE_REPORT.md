# SakhiBiz Passport — Final Release Report

**Date:** 2026-12-29  
**Overall Status:** **READY FOR PR MERGE & RENDER DEPLOY** *(Production Supabase DB migrations complete & `23/23 PASS`; awaiting PR merge, `PASSPORT_SIGNING_KEY` + Render deploy, Auth test/reviewer setup, and POCO X6 Pro physical voice testing)*

## 1. Repository & GitHub Branch

- **Repository:** `https://github.com/lalith-h-15/Sakhi-Bizz.git`
- **Base `main`:** `7cf4b263a7bb1c8a9389a01e50c6a65933dc755f`
- **Release branch:** `feature/passport-150` (contains repaired bundle `60ca595f`, AUD-11/AUD-12 commit `a0a9e61`, migration 7 commit `a2de2a9`, and corrective patch + post-migration reports)
- **PR URL (ready to open/merge after approval):** https://github.com/lalith-h-15/Sakhi-Bizz/pull/new/feature/passport-150
- **Merge conflicts vs `origin/main`:** **None**
- **Tracked secrets / `.env` / backup CSVs / `.bundle`:** **None** (only `.env.example` is tracked)

## 2. Production Database (Supabase `iixqtklfzvirwhasruws`) — **COMPLETE**

- **Verified against production:**
  - `supabase/patches/20261229120000_patch_old_business_book.sql`: **SUCCESS** (upgraded OLD file 5 → REPAIRED file 5 without rerunning full file 5)
  - `supabase/migrations/20261230090000_catalogue_statements_reviews.sql` (file 6): **SUCCESS**
  - `supabase/migrations/20261231090000_aud09_aud10_hardening.sql` (file 7): **SUCCESS**
  - `supabase/verify.sql`: **`23/23 PASS`**
  - `supabase/status.sql`: All **25 tables** exist, files **1–6 applied**, zero data loss (`customers`=4, `aliases`=25, `orders`=5, `turns`=10, `payments`=2, `payment_allocations`=2, `ledger_events`=0, `order_balances`=5, `received`=80,000 paise, `orders`=890,000 paise, `owed`=810,000 paise, `payments without own turn`=0).
  - See [SUPABASE_PRODUCTION_VERIFICATION_REPORT.md](SUPABASE_PRODUCTION_VERIFICATION_REPORT.md) for complete evidence.

## 3. Defects Resolved (AUD-01 through AUD-12)

- **AUD-01 to AUD-08:** Verified in repaired release commit `60ca595f` and covered by unit/DB tests.
- **AUD-09 (Low):** Fixed in migration 7 (`public.passport()` excludes `'answered'` when selecting the authoritative reviewer outcome).
- **AUD-10 (Low):** Fixed in migration 7 (`public.add_document()` enforces size/MIME/magic-byte signatures + `evidence_file_not_empty` constraint).
- **AUD-11 (Low):** Fixed in `lib/redact.ts` (preserves numeric dates followed by amounts while still redacting trailing phone/account numbers).
- **AUD-12 (Low):** Fixed in `lib/files/csv.ts` (escapes formulas even after leading whitespace/newlines).

## 4. Automated Verification Matrix

| Check | Scope | Result | Status |
|---|---|---|---|
| `npm run typecheck` | Local | Exit `0` | **PASS** |
| `npm run lint` | Local | `0` warnings, `0` errors (`229` files) | **PASS** |
| `npm test` | Local (mocked AI/speech) | `24/24` files, **`1,179/1,179`** passed | **PASS** |
| `npm run test:db` | Local PG `17.12` | `12/12` files, **`153/153`** passed (incl. `OLD→patch→6→7` & `23/23` `verify.sql`) | **PASS** |
| `npm run build` | Local | `Next.js 16.5.3` Turbopack, `56` routes, exit `0` | **PASS** |
| Migrations & `verify.sql` | Production (`iixqtklfzvirwhasruws`) | `patch` + `6` + `7` SUCCESS, **`23/23 PASS`**, baseline preserved | **PASS** |
| Playwright E2E | Prior report (`60ca595f`) | `148/148` (not re-run locally) | **NOT TESTED** |
| Live Render deploy & `/api/health?full=1` | Production Render | Pre-deploy returns `{"ok":true}` only | **NOT YET TESTED** |
| Live Sarvam/Gemini voice & POCO X6 Pro | Physical device | `P-01`–`P-38` | **NOT YET TESTED** |

## 5. Render Configuration Readiness

- **Required env var NAMES (verified against `lib/env.ts` & `.env.example`):** `NODE_VERSION` (`22.24.0`), `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DEMO_EMAIL`, `SARVAM_API_KEY`, `GEMINI_API_KEY`, `PASSPORT_SIGNING_KEY`.
- **Optional:** `PASSPORT_OLD_PUBLIC_KEYS`, `APP_URL`.
- **Must NOT be set in Render:** `SAKHIBIZ_E2E_MODE`, `SARVAM_BASE_URL`, `GEMINI_BASE_URL`, `HOSTED_*`.
- **Build / Start / Health:** `npm ci && npm run build` · `npm start` · `/api/health`.

## 6. Smoke-Test Plan (After Render Deploy — Non-Destructive)

1. `GET /api/health?full=1` → deployed commit, `"database":"ready"`, `"signedPassports":true`.
2. Sign in/out on `/sign-in`; confirm existing demo account shows intact baseline (`4` customers, `5` orders, `2` payments, `₹8,100` due).
3. On a **separate synthetic practice account** only: create customer, order, payment (verify confirmation required before persistence), check ledger/balance math, record typed/voice input + correction, upload valid bill image (and confirm invalid/empty upload is rejected), import sample UPI CSV + reconcile, check formula escaping on CSV export, generate report PDF & signed passport + QR verify, share entries with reviewer account without names and test owner reply vs unresolved `personal` flag (AUD-09).
4. Verify mobile layout & error handling on `/today`, `/history`, `/reports`, `/statements`, `/passport`, `/review`.

## 7. Accounts Setup (Not Yet Executed — Requires Approval)

1. Supabase → Authentication → Users → Add user (auto-confirm ticked): one empty synthetic test account, one separate reviewer account.
2. Update the three placeholders (`reviewer@example.com`, reviewer name, group name) in `supabase/make-reviewer.sql` and run once in SQL Editor. Store the returned reviewer code privately.

## 8. Remaining Actions Requiring Your Approval / Physical Device

1. Approve & merge PR `main...feature/passport-150`.
2. Run `node scripts/make-signing-key.mjs` locally → store `PASSPORT_SIGNING_KEY` in Render Environment (+ password manager) → trigger Render deploy.
3. Approve creating the synthetic test & reviewer Auth users and running `supabase/make-reviewer.sql`.
4. Complete physical POCO X6 Pro testing (`P-01`–`P-38`) including Kannada, Hindi, and English voice tests ([POCO_X6_PRO_REMAINING_TESTS.md](POCO_X6_PRO_REMAINING_TESTS.md)).
