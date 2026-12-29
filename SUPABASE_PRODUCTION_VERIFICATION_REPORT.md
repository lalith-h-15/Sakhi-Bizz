# SakhiBiz Passport — Supabase Production Verification Report

**Date & Time:** 2026-12-29 18:42 IST  
**Overall Status:** **COMPLETE (DATABASE MIGRATIONS & 23/23 VERIFICATION PASSED)**  
**Project Name:** `sakhibiz-validation` (`lalith-h-15's Org`, Free Plan)  
**Project Reference ID:** `iixqtklfzvirwhasruws`  
**Data API URL:** `https://iixqtklfzvirwhasruws.supabase.co/rest/v1/`  
**Render `SUPABASE_URL` match:** **CONFIRMED** (`https://iixqtklfzvirwhasruws.supabase.co`)

---

## 1. Pre-Migration Findings (Read-Only Forensics)

- **Existing migration state before upgrade:** Files 1–4 `applied`, **OLD (pre-`60ca595`) file 5 (`business_book`) `applied`** (`0/5` repaired objects existed), file 6 `NOT applied`, file 7 `NOT applied`.
- **Ledger & `turns` anomaly resolved:**
  - `ledger_events = 0` is expected because the old `public.reset_demo()` seed (migration 2, lines `668–695`) inserts the 2 demo payments directly without `ledger_events`.
  - `turns = 10` = `2` `confirmed`/`payment` + `8` `failed`/`payment` (zero financial impact).
- **Private CSV backups (outside Git):** All 6 populated tables exported and verified (`C:\Users\lalit\.gemini\antigravity\scratch\sakhibiz-private-backup-2026-12-29\`):
  - `customers_rows.csv` (`4` rows, `636` B)
  - `aliases_rows.csv` (`25` rows, `3,254` B)
  - `orders_rows.csv` (`5` rows, `946` B)
  - `turns_rows.csv` (`10` rows, `3,493` B)
  - `payments_rows.csv` (`2` rows, `471` B)
  - `payment_allocations_rows.csv` (`2` rows, `604` B)

## 2. Production Migrations Executed (Each Once, Exact Order)

| Order | File | Result |
|---:|---|---|
| 1 | `supabase/patches/20261229120000_patch_old_business_book.sql` (OLD file 5 → REPAIRED file 5) | **SUCCESS** |
| 2 | `supabase/migrations/20261230090000_catalogue_statements_reviews.sql` (file 6) | **SUCCESS** |
| 3 | `supabase/migrations/20261231090000_aud09_aud10_hardening.sql` (file 7, AUD-09 & AUD-10) | **SUCCESS** |
| 4 | `supabase/verify.sql` | **23/23 `PASS`** |
| 5 | `supabase/status.sql` | **SUCCESS (baseline preserved)** |

*(Full original migration 5 was NOT rerun. Existing migrations 5, 6, and 7 remain unmodified.)*

## 3. Before vs After Data Preservation Comparison

| Item | Before | After | Match |
|---|---:|---:|---|
| `customers` | `4` | `4` | **YES** |
| `aliases` | `25` | `25` | **YES** |
| `orders` | `5` | `5` | **YES** |
| `turns` | `10` | `10` | **YES** |
| `payments` | `2` | `2` | **YES** |
| `payment_allocations` | `2` | `2` | **YES** |
| `ledger_events` | `0` | `0` | **YES** |
| `order_balances` | `5` | `5` | **YES** |
| `money received, in paise` | `80000` | `80000` | **YES** |
| `order totals, in paise` | `890000` | `890000` | **YES** |
| `still owed, in paise` | `810000` | `810000` | **YES** |
| `payments without their own turn` | `0` | `0` | **YES** |
| Tables present | `17` | **`25`** | **PASS** |
| Migration files 1–6 status | `1–5 applied, 6 NOT` | **`1–6 applied`** | **PASS** |

## 4. Verification Scope Separation

| Check | Scope | Status |
|---|---|---|
| Corrective patch + migrations 6 & 7 + `verify.sql` 23/23 | **Production (`iixqtklfzvirwhasruws`)** | **PASS** |
| Data preservation (`status.sql` before vs after) | **Production (`iixqtklfzvirwhasruws`)** | **PASS** |
| Full DB suite (`12` files, `153/153`, incl. `OLD→patch→6→7`) | **Local PostgreSQL `17.12`** | **PASS** |
| AUD-09 & AUD-10 behavior tests | **Local PostgreSQL `17.12`** | **PASS** |
| Auth user creation & `5-make-reviewer.sql` | **Production Auth** | **NOT YET TESTED (awaiting approval)** |
| End-to-end app smoke test on deployed Render app | **Production Render** | **NOT YET TESTED (PR not merged / deployed)** |
| Live Sarvam/Gemini voice tests & POCO X6 Pro (`P-01`–`P-38`) | **Physical device** | **NOT YET TESTED** |

## 5. Remaining Actions (Require Separate Approval / Manual Execution)

1. Merge PR `main...feature/passport-150` on GitHub.
2. Generate `PASSPORT_SIGNING_KEY` (`node scripts/make-signing-key.mjs`), set it in Render Environment (and password manager), confirm no test overrides exist, and deploy `main`.
3. Verify `https://sakhi-bizz.onrender.com/api/health?full=1` returns deployed commit, `"database":"ready"`, and `"signedPassports":true`.
4. Create synthetic empty test account + separate reviewer account in Supabase Auth (auto-confirm ticked), then run `supabase/make-reviewer.sql` with real reviewer details.
5. Complete physical POCO X6 Pro testing (`P-01`–`P-38`) including Kannada, Hindi, and English voice tests.
