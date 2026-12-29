# SakhiBiz Passport — Final Deployment Checklist

> **Never paste API keys, passwords, or `PASSPORT_SIGNING_KEY` in chat or GitHub.**

## 1. Supabase (production project `iixqtklfzvirwhasruws`) — **COMPLETE**

- [x] Confirm project address under **Settings → Data API** matches `SUPABASE_URL` in Render (`https://iixqtklfzvirwhasruws.supabase.co`).
- [x] Export all 6 populated tables as private local CSV backups (`customers`=4, `aliases`=25, `orders`=5, `turns`=10, `payments`=2, `payment_allocations`=2).
- [x] Run pre-migration `supabase/status.sql` and forensic check (confirmed OLD file 5 applied).
- [x] Run `supabase/patches/20261229120000_patch_old_business_book.sql` **once** — **SUCCESS**.
- [x] Run `supabase/migrations/20261230090000_catalogue_statements_reviews.sql` (file 6) **once** — **SUCCESS**.
- [x] Run `supabase/migrations/20261231090000_aud09_aud10_hardening.sql` (file 7) **once** — **SUCCESS**.
- [x] Run `supabase/verify.sql` — **`23/23 PASS`**.
- [x] Run post-migration `supabase/status.sql` — all **25 tables**, files **1–6 applied**, exact baseline preserved.

## 2. Render Environment (before merging PR)

- [ ] Locally run `node scripts/make-signing-key.mjs` on branch `feature/passport-150`.
- [ ] Paste the generated key into Render → Environment as `PASSPORT_SIGNING_KEY` (and save a copy in your password manager).
- [ ] Confirm required variables are set:
  - `NODE_VERSION` = `22.24.0`
  - `SUPABASE_URL`
  - `SUPABASE_PUBLISHABLE_KEY`
  - `DEMO_EMAIL`
  - `SARVAM_API_KEY`
  - `GEMINI_API_KEY`
  - `PASSPORT_SIGNING_KEY`
- [ ] Optional: `PASSPORT_OLD_PUBLIC_KEYS`, `APP_URL`.
- [ ] Remove any test overrides if present: `SAKHIBIZ_E2E_MODE`, `SARVAM_BASE_URL`, `GEMINI_BASE_URL`, `HOSTED_*`.
- [ ] Confirm Build command = `npm ci && npm run build`, Start command = `npm start`, Health check path = `/api/health`.

## 3. GitHub PR & Merge (requires separate approval)

- [ ] Open `https://github.com/lalith-h-15/Sakhi-Bizz/pull/new/feature/passport-150`
- [ ] Review diff (no `.env`, secrets, backup CSVs, or unintended files).
- [ ] Merge PR into `main`.

## 4. Verify Production Deployment

- [ ] Wait for Render auto-deploy (or click **Manual Deploy → Deploy latest commit**).
- [ ] Open `https://sakhi-bizz.onrender.com/api/health?full=1`.
- [ ] Confirm response includes:
  - Deployed commit matching the merged release
  - `"database":"ready"`
  - `"signedPassports":true`
- [ ] Open `https://sakhi-bizz.onrender.com/sign-in` and confirm HTTP `200`.

## 5. Accounts (do NOT empty the existing demo account — requires separate approval)

- [ ] Supabase → Authentication → Users → Add user (auto-confirm ticked):
  - One empty **synthetic test account** (for POCO X6 Pro testing)
  - One **reviewer account** (separate from business accounts)
- [ ] Update the three placeholders in `supabase/make-reviewer.sql` and run it **once** in SQL Editor. Save the returned reviewer code privately.

## 6. Final Manual Tests

- [ ] Complete [POCO_X6_PRO_REMAINING_TESTS.md](POCO_X6_PRO_REMAINING_TESTS.md) (and full P-01–P-38 in [FINAL_POCO_X6_PRO_PHYSICAL_TEST_REPORT.md](reports/FINAL_POCO_X6_PRO_PHYSICAL_TEST_REPORT.md)) on the physical POCO X6 Pro.
- [ ] Test real microphone recognition in Kannada, Hindi, and English.
