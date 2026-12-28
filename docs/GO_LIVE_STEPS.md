# Go live: exact steps

About 20 minutes. Do them in this order. Never paste a key or password in a chat.

The three SQL files are also in the project: `1-status.sql` is `supabase/status.sql`, `2-migration.sql` is `supabase/migrations/20261229090000_business_book.sql`, `3-verify.sql` is `supabase/verify.sql`.

## Part 1. Supabase (SQL Editor, the project that the live site uses)

Check first that the project is the right one: Settings, Data API. Its address must equal `SUPABASE_URL` in Render, Environment.

If the project has backups (Database, Backups), check that a recent one exists. On a plan without backups, open the Table Editor and export the eight tables of the first list below as CSV. Keep them on your computer only, because they hold names and amounts.

1. **Look.** New query, paste `1-status.sql`, Run. It only reads. Expected before the change:

   | Line | Expected |
   |---|---|
   | customers 4, aliases 25, orders 5, turns 2, payments 2, payment_allocations 2 | same |
   | still owed, in paise | 810000 |
   | files 1 to 4 | applied |
   | file 5, business_book | **NOT applied** |

   If file 5 already says "applied", **skip step 2**. If one of files 1 to 4 says "NOT applied", stop and send me the result. Other counts are fine if you used the app since then. Note them.
2. **Change.** New query, paste all of `2-migration.sql`, Run **once**. Expected: "Success. No rows returned". Supabase may warn about destructive operations, because the file replaces some rules and functions. It deletes no record.
   - If it shows an error, nothing was changed. Do not try again. Send me the message.
   - If the page loses its connection, do not run it again. Run `1-status.sql` and look at file 5.
3. **Check.** New query, paste `3-verify.sql`, Run. All 20 lines say PASS.
4. **Look again.** Run `1-status.sql` once more. The first ten counts and the three sums are the same as in step 1. File 5 says "applied".

`SAKHIBIZ_FINAL_LIVE_MIGRATION.sql` on your computer should hold the same change with the checks behind it. I have not seen that file. Use **either** that file **or** `2-migration.sql`, never both. I recommend `2-migration.sql`, because it is the one I tested.

## Part 2. GitHub (Windows PowerShell, account lalith-h-15)

This compares before it changes anything, and never overwrites history.

```
cd ~\Downloads
tar -xf sakhibiz-passport.zip
git clone https://lalith-h-15@github.com/lalith-h-15/Sakhi-Bizz.git sakhi-live
```

**Is your Antigravity folder different from my ZIP?**

```
robocopy "C:\Users\lalit\.gemini\antigravity\scratch\sakhibiz-passport-work\sakhibiz-passport" antigravity-copy /E /XD node_modules .next .git test-results /XF .env.local
git diff --no-index --stat --ignore-cr-at-eol antigravity-copy sakhibiz-passport
```

The first line makes a copy without the large folders and without your keys. The second lists every file that differs. Extra reports and the SQL file are fine. If files under `app`, `components`, `lib`, `supabase` or `tests` are listed, stop and send me the list, so that no work of yours is lost.

**Then put the new version in your repository:**

```
robocopy sakhibiz-passport sakhi-live /E /XD .git node_modules .next /XF .env.local
cd sakhi-live
git rm --ignore-unmatch components/top-bar.tsx components/use-language.ts
git add -A
git status --short
```

Check the list. `.env.local` must not be in it. Then:

```
git commit -m "SakhiBiz Passport"
git push
```

If the push is refused, do not force it. Send me the message.

## Part 3. Render

1. Settings: Build command `npm ci && npm run build`, Start command `npm start`, Health check path `/api/health`.
2. Environment: `NODE_VERSION` = `22.24.0`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DEMO_EMAIL`, `SARVAM_API_KEY`, `GEMINI_API_KEY`. Remove `SAKHIBIZ_E2E_MODE`, `SARVAM_BASE_URL`, `GEMINI_BASE_URL` and `HOSTED_…` if they are there.
3. The push starts a deploy by itself if auto-deploy is on. If not: Manual Deploy, Deploy latest commit.
4. When it is live, write "deployed" in the thread. I then check the public address from here.

## Part 4. Phone

Make an empty account first: Supabase, Authentication, Users, Add user, auto-confirm ticked. In the app tap "Use another account". Use invented names only. Then follow `reports/POCO_X6_PRO_DEVICE_TEST_REPORT.md` and send me the results and screenshots.

Leave the existing account as it is. "Empty this demo account" would delete its records for good.
