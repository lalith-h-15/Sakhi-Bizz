# SakhiBiz Passport — Final Deployment Checklist

> **Order matters:** Database first → signing key & Render env → PR merge → verify health → accounts → POCO testing.
> Never paste API keys, passwords, or `PASSPORT_SIGNING_KEY` in chat or GitHub.

## 1. Supabase (production project matching Render's `SUPABASE_URL`)

- [ ] Confirm project address under **Settings → Data API** matches `SUPABASE_URL` in Render.
- [ ] Confirm a recent backup exists under **Database → Backups** (or export all tables to private local CSVs via Table Editor).
- [ ] Run `supabase/status.sql` (`1-status.sql`) in SQL Editor and save the output/screenshot.
- [ ] **Safety gate:**
  - If `file 5, business_book` says **`applied`**, **STOP** and do not run file 5.
  - If any of files 1–4 says **`NOT applied`**, **STOP**.
- [ ] Only if files 1–4 are `applied` and file 5 is `NOT applied`:
  - [ ] Run `supabase/migrations/20261229090000_business_book.sql` (`2-migration-business-book-REPAIRED.sql`) **once**.
  - [ ] Run `supabase/migrations/20261230090000_catalogue_statements_reviews.sql` (`3-migration-statements-reviews-REPAIRED.sql`) **once**.
  - [ ] Run `supabase/migrations/20261231090000_aud09_aud10_hardening.sql` (file 7, AUD-09 & AUD-10 hardening) **once**.
- [ ] Run `supabase/verify.sql` (`4-verify-REPAIRED.sql`). Confirm **all 23 rows say `PASS`**.
- [ ] Run `supabase/status.sql` again. Confirm counts/sums match step 1 and both files 5 & 6 say **`applied`**.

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
- [ ] Remove any test overrides if present: `SAKHIBIZ_E2E_MODE`, `SARVAM_BASE_URL`, `GEMINI_BASE_URL`, `HOSTED_*`.
- [ ] Confirm Build command = `npm ci && npm run build`, Start command = `npm start`, Health check path = `/api/health`.

## 3. GitHub PR & Merge

- [ ] Open `https://github.com/lalith-h-15/Sakhi-Bizz/compare/main...feature/passport-150`
- [ ] Review diff (no `.env`, secrets, or unintended files).
- [ ] Merge PR into `main` (only **after** Section 1 & 2 pass).

## 4. Verify Production Deployment

- [ ] Wait for Render auto-deploy (or click **Manual Deploy → Deploy latest commit**).
- [ ] Open `https://sakhi-bizz.onrender.com/api/health?full=1`.
- [ ] Confirm response includes:
  - Deployed commit matching the merged release
  - `"database":"ready"`
  - `"signedPassports":true`
- [ ] Open `https://sakhi-bizz.onrender.com/sign-in` and confirm HTTP `200`.

## 5. Accounts (do NOT empty the existing demo account)

- [ ] Supabase → Authentication → Users → Add user (auto-confirm ticked):
  - One empty **synthetic test account** (for POCO X6 Pro testing)
  - One **reviewer account** (separate from business accounts)
- [ ] Update the three placeholders in `supabase/make-reviewer.sql` (`5-make-reviewer.sql`) and run it in SQL Editor. Save the returned reviewer code privately.

## 6. Final Manual Tests

- [ ] Complete `POCO_X6_PRO_REMAINING_TESTS.md` on the physical POCO X6 Pro (Android/HyperOS + Chrome).
- [ ] Test real microphone recognition in Kannada, Hindi, and English.
