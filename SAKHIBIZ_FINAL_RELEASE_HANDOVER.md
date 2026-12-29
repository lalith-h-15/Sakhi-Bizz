# SakhiBiz Passport — Final Release Handover

**Date:** 2026-12-29 18:48 IST  
**Overall Release Status:** **DATABASE COMPLETE & CODE READY — AWAITING LIVE CATALOG AUDIT, PR MERGE, RENDER DEPLOY, AUTH/REVIEWER SETUP & POCO X6 PRO PHYSICAL VOICE TESTING**

---

## 1. Verified Repository & Commit

- **GitHub:** `https://github.com/lalith-h-15/Sakhi-Bizz`
- **Local workspace:** `C:\Users\lalit\.gemini\antigravity\scratch\sakhi-150-release`
- **Release branch:** `feature/passport-150`
- **Base `main` commit:** `7cf4b263a7bb1c8a9389a01e50c6a65933dc755f` (unchanged)
- **Verified code & reports commit:** `e2ee3376f2370ce973ee1a7cc76a2b838d02547f` (clean working tree prior to adding this handover; `0` behind, `12` ahead of `origin/main`; zero merge conflicts)
- **PR URL (ready to open/merge with your approval):** https://github.com/lalith-h-15/Sakhi-Bizz/pull/new/feature/passport-150

## 2. Production Supabase Project Identity

- **Project name:** `sakhibiz-validation` (`lalith-h-15's Org`, Free Plan — no automated backups)
- **Project ref:** `iixqtklfzvirwhasruws`
- **Project URL:** `https://iixqtklfzvirwhasruws.supabase.co`
- **Render `SUPABASE_URL` match:** **Confirmed** by user.

## 3. Database Migration & Catalog Audit Results

- **Production migrations executed once each (PASS):**
  1. `supabase/patches/20261229120000_patch_old_business_book.sql` (OLD file 5 → REPAIRED file 5) — **SUCCESS**
  2. `supabase/migrations/20261230090000_catalogue_statements_reviews.sql` (file 6) — **SUCCESS**
  3. `supabase/migrations/20261231090000_aud09_aud10_hardening.sql` (file 7, AUD-09 & AUD-10) — **SUCCESS**
  4. `supabase/verify.sql` — **`23/23 PASS`**
  5. `supabase/status.sql` — **SUCCESS** (all **25 tables** exist; migration files **1–6 applied**)
- **Original full migration 5:** NOT rerun. Migrations 5, 6, and 7 remain unmodified.
- **Final read-only catalog inspection (patch columns, patch functions, M6 tables, AUD-09 & AUD-10 definitions):** **BLOCKED** — No `psql`/`supabase` CLI or Supabase MCP plugin connected locally, and the browser subagent previously hit `RESOURCE_EXHAUSTED (code 429): Individual quota reached`. One-click read-only SQL query is ready in our previous turn to confirm live catalog definitions.

## 4. Baseline Preservation Evidence (`iixqtklfzvirwhasruws`)

- **Private CSV backups (outside Git):** All 6 populated tables exported & verified at `C:\Users\lalit\.gemini\antigravity\scratch\sakhibiz-private-backup-2026-12-29\` (`customers`=4, `aliases`=25, `orders`=5, `turns`=10, `payments`=2, `payment_allocations`=2).
- **Before vs after counts & monetary totals — exact match:**
  - `customers`: `4` · `aliases`: `25` · `orders`: `5` · `turns`: `10` (`2` confirmed + `8` failed) · `payments`: `2` · `payment_allocations`: `2` · `ledger_events`: `0` *(expected from old `reset_demo()`)* · `order_balances`: `5`
  - `received`: `80,000` paise (`₹800`) · `order totals`: `890,000` paise (`₹8,900`) · `still owed`: `810,000` paise (`₹8,100`) · `payments without own turn`: `0`

## 5. Automated Test Results & Exact Commit Tested

| Check | Commit / Scope | Result | Status |
|---|---|---|---|
| `npm run typecheck` | `e2ee337` (local) | Exit `0` | **PASS** |
| `npm run lint` | `e2ee337` (local) | `0` warnings, `0` errors (`229` files) | **PASS** |
| `npm test` | `e2ee337` (local, mocked AI/speech) | `24/24` files, **`1,179/1,179`** passed | **PASS** |
| `npm run test:db` | `e2ee337` (local PG `17.12`) | `12/12` files, **`153/153`** passed (`OLD→patch→6→7` + `23/23` `verify.sql`) | **PASS** |
| `npm run build` | `e2ee337` (local) | `Next.js 16.5.3` Turbopack, `56` routes, exit `0` | **PASS** |
| Production migrations + `verify.sql` | `iixqtklfzvirwhasruws` | **`23/23 PASS`**, baseline preserved | **PASS** |
| Playwright E2E | Prior commit `60ca595f` only (`148/148`) | **Not rerun on `e2ee337`** | **NOT TESTED** |
| Live Sarvam / Gemini APIs | External APIs | Skipped (mocked in unit tests) | **NOT TESTED** |
| Physical POCO X6 Pro (`P-01`–`P-38`) | Physical device | Pending owner | **NOT TESTED** |

## 6. GitHub PR Status

- **Branch:** `feature/passport-150` pushed cleanly (non-force).
- **PR:** Ready to open & merge at https://github.com/lalith-h-15/Sakhi-Bizz/pull/new/feature/passport-150 (not opened/merged — awaiting your explicit confirmation).
- **Conflicts vs `main`:** None.

## 7. Render Readiness & Deployment Status

- **Live URL:** `https://sakhi-bizz.onrender.com`
- **Live health probe (2026-12-29 18:47 IST):** `GET /api/health?full=1` returned **HTTP `502 Bad Gateway`** (`Request ID: a7191756d97090cd-SIN`). Earlier during this session it returned HTTP `200` `{"ok":true}` (old release). Not deployed yet.
- **Required env var NAMES:** `NODE_VERSION` (`22.24.0`), `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DEMO_EMAIL`, `SARVAM_API_KEY`, `GEMINI_API_KEY`, `PASSPORT_SIGNING_KEY` (generate locally with `node scripts/make-signing-key.mjs`; store in Render + password manager).
- **Optional:** `PASSPORT_OLD_PUBLIC_KEYS`, `APP_URL`.
- **Must NOT be set:** `SAKHIBIZ_E2E_MODE`, `SARVAM_BASE_URL`, `GEMINI_BASE_URL`, `HOSTED_*`.
- **Build / Start / Health:** `npm ci && npm run build` · `npm start` · `/api/health`.

## 8. Authentication / Reviewer Setup Status

- **Existing Auth users:** `2` visible rows (preserved untouched).
- **Synthetic empty test account & reviewer account:** **NOT CREATED** (awaiting your explicit confirmation).
- **Steps when approved:** Create both users in Supabase Auth (`auto-confirm` ticked), edit the three placeholders in `supabase/make-reviewer.sql`, run it **once** in SQL Editor, and save the returned reviewer code privately.

## 9. Security Findings

- **AUD-01 to AUD-08:** Fixed in `60ca595f` and covered by automated tests.
- **AUD-09 & AUD-10:** Fixed via migration 7 (`20261231090000_aud09_aud10_hardening.sql`), applied to production.
- **AUD-11 & AUD-12:** Fixed in `lib/redact.ts` and `lib/files/csv.ts`, pending PR merge & Render deploy.
- **Secret-leak check:** Zero `.env`, backup CSV, `.pem`, `.key`, or `.bundle` files tracked in Git.

## 10. All Outstanding Blockers

1. **Live Render app returned HTTP `502 Bad Gateway`** on `GET /api/health?full=1` (old service unavailable/restarting — new release not deployed yet).
2. **Final live catalog audit query** (`patch`/`M6`/`M7` definitions) blocked by browser subagent `429` quota limit and missing local Supabase CLI/MCP.
3. **PR merge, `PASSPORT_SIGNING_KEY` setup, Render deploy, and Auth/reviewer setup** require your explicit approval.
4. **Physical POCO X6 Pro + real Kannada/Hindi/English voice testing** require your phone and voice.

## 11. Exact Actions Requiring Your Approval / Execution

1. Run the one-click read-only catalog audit query in Supabase SQL Editor (`iixqtklfzvirwhasruws`) to confirm `M7` definitions live.
2. Run `node scripts/make-signing-key.mjs` locally → add `PASSPORT_SIGNING_KEY` to Render Environment (and save in password manager); verify no test-only env vars are set.
3. Approve & merge PR `main...feature/passport-150` on GitHub.
4. Deploy `main` on Render and verify `https://sakhi-bizz.onrender.com/api/health?full=1` shows deployed commit, `"database":"ready"`, and `"signedPassports":true`.
5. Approve creating the synthetic test & reviewer Auth users and running `supabase/make-reviewer.sql`.

## 12. Exact POCO X6 Pro Tests You Must Perform

Follow [POCO_X6_PRO_REMAINING_TESTS.md](POCO_X6_PRO_REMAINING_TESTS.md) (and full matrix [FINAL_POCO_X6_PRO_PHYSICAL_TEST_REPORT.md](reports/FINAL_POCO_X6_PRO_PHYSICAL_TEST_REPORT.md)) — all marked **`NOT TESTED`**:
- **Voice:** Kannada (`P-07`), Hindi (`P-08`), English (`P-09`), mic permission block/allow (`P-31`), >30s auto-stop (`P-34`).
- **Core flow:** Sign-in & practice onboarding (`P-01`–`P-03`), 5-event voice capture/correction/explicit save (`P-11`–`P-13`), ledger & report consistency (`P-21`–`P-23`), double-tap Save idempotency (`P-35`).
- **Device & files:** Bill/photo upload (`P-26`), signed passport & QR scan (`P-24`–`P-25`), reviewer isolation (`P-27`–`P-28`), slow/dropped network (`P-32`–`P-33`), app switch/reload (`P-14`, `P-30`, `P-38`), rotation/large font (`P-36`), PWA install (`P-37`).
