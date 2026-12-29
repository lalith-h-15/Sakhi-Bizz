# Go live: exact steps

About 25 minutes. **Database first, then code.** Never paste a key or password in a chat.

| File | Same as |
|---|---|
| `1-status.sql` | `supabase/status.sql` |
| `2-migration-business-book-REPAIRED.sql` | `supabase/migrations/20261229090000_business_book.sql` (file 5) |
| `3-migration-statements-reviews-REPAIRED.sql` | `supabase/migrations/20261230090000_catalogue_statements_reviews.sql` (file 6, new) |
| `4-verify-REPAIRED.sql` | `supabase/verify.sql` |
| `5-make-reviewer.sql` | `supabase/make-reviewer.sql` |
| `sakhibiz-150-repaired.bundle` | All new commits. It replaces `sakhibiz-150.bundle` and `sakhibiz-repair.bundle` |

Use only the files with REPAIRED or repaired in the name. The ones without it, downloaded before 29 December 2026, 16:00, hold the defects AUD-01 to AUD-08.

## Part 1. Supabase (SQL Editor, the project that the live site uses)

Check that the project is the right one: Settings, Data API. Its address must equal `SUPABASE_URL` in Render. Check under Database, Backups that a recent backup exists. On a plan without backups, export the tables as CSV in the Table Editor, and keep them on your computer only.

1. **Look.** New query, paste `1-status.sql`, Run. It only reads. Keep a picture of the result. On 2026-12-28 I expected customers 4, orders 5, payments 2 and 810000 still owed. Other counts are fine if you used the app since then.
2. **File 5.** If the line "file 5, business_book" says "applied", **stop and tell me**: that was the older file, and it needs a small extra file instead. If it says "NOT applied", paste all of `2-migration-business-book-REPAIRED.sql` and Run **once**. Expected: "Success. No rows returned".
3. **File 6.** Paste all of `3-migration-statements-reviews-REPAIRED.sql` and Run **once**. Expected: the same.
4. **Check.** Paste `4-verify-REPAIRED.sql`, Run. All 23 lines say PASS.
5. **Look again.** Run `1-status.sql` once more. The counts and sums of step 1 are the same. Files 5 and 6 say "applied".

Supabase may warn about destructive operations, because rules and functions are replaced. No record is deleted. If a file shows an error, nothing of it was changed. Do not try again. Send me the message. If the page loses its connection, run `1-status.sql` first and look at files 5 and 6.

Do not also run `SAKHIBIZ_FINAL_LIVE_MIGRATION.sql`. If you already ran it, step 1 shows file 5 as "applied". Then stop and tell me.

## Part 2. GitHub (Windows PowerShell, account lalith-h-15)

Put `sakhibiz-150-repaired.bundle` in Downloads.

```
cd ~\Downloads
git clone https://lalith-h-15@github.com/lalith-h-15/Sakhi-Bizz.git sakhi-150
cd sakhi-150
git fetch ..\sakhibiz-150-repaired.bundle feature/passport-150:feature/passport-150
git log --oneline main..feature/passport-150
git push origin feature/passport-150
```

If a line is refused, do not force it. Send me the message. **Before you merge, do part 3, step 1.** Then open https://github.com/lalith-h-15/Sakhi-Bizz/compare/main...feature/passport-150, make a pull request and merge it. Render deploys `main`.

## Part 3. Render

1. **New setting.** On your computer, in the folder `sakhi-150`, run `node scripts/make-signing-key.mjs` (first `git checkout feature/passport-150`). Copy the first long line into Render, Environment, as `PASSPORT_SIGNING_KEY`. Keep a copy in your password manager, and never in GitHub or a chat. Without it the app works, but offers no signed passports.
2. The other settings stay: `NODE_VERSION` = `22.24.0`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DEMO_EMAIL`, `SARVAM_API_KEY`, `GEMINI_API_KEY`. Build `npm ci && npm run build`, start `npm start`, health check `/api/health`. Remove `SAKHIBIZ_E2E_MODE`, `SARVAM_BASE_URL`, `GEMINI_BASE_URL` and `HOSTED_…` if they are there.
3. The merge starts a deploy. If not: Manual Deploy, Deploy latest commit.
4. Open `https://sakhi-bizz.onrender.com/api/health?full=1`. It should show a commit, `"database":"ready"` and `"signedPassports":true`. `"old"` means that part 1 is missing.
5. Write "deployed" in the thread. I then check the public address from here.

**Going back:** redeploy the earlier version in Render and leave the database as it is.

## Part 4. Accounts and phone

1. Supabase, Authentication, Users, Add user, auto-confirm ticked: one for the test, one for the reviewer.
2. Change the three texts in `5-make-reviewer.sql` and run it. The answer shows the reviewer's code.
3. On the phone tap "Use another account". Use invented names and tick "practice account". Then follow `reports/FINAL_POCO_X6_PRO_PHYSICAL_TEST_REPORT.md`.

Leave the existing account as it is. "Empty this demo account" would delete its records for good.
