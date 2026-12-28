# Go live: exact steps

About 20 minutes. The Passport version is already online. If you have not done part 1 yet, do it now, because without it nothing can be saved. Never paste a key or password in a chat.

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

## Part 2. GitHub: the repair branch (Windows PowerShell, account lalith-h-15)

Put `sakhibiz-repair.bundle` in Downloads. It holds only the new commits on top of your `main`.

```
cd ~\Downloads
git clone https://lalith-h-15@github.com/lalith-h-15/Sakhi-Bizz.git sakhi-repair
cd sakhi-repair
git fetch ..\sakhibiz-repair.bundle repair/voice-and-readiness:repair/voice-and-readiness
git log --oneline main..repair/voice-and-readiness
git push origin repair/voice-and-readiness
```

The fourth command lists the new commits. If the third or last one is refused, do not force it. Send me the message.

Then open https://github.com/lalith-h-15/Sakhi-Bizz/compare/main...repair/voice-and-readiness, make a pull request and merge it when you are ready. Render deploys `main`.

## Part 3. Render

1. Settings: Build command `npm ci && npm run build`, Start command `npm start`, Health check path `/api/health`.
2. Environment: `NODE_VERSION` = `22.24.0`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DEMO_EMAIL`, `SARVAM_API_KEY`, `GEMINI_API_KEY`. Remove `SAKHIBIZ_E2E_MODE`, `SARVAM_BASE_URL`, `GEMINI_BASE_URL` and `HOSTED_…` if they are there.
3. The push starts a deploy by itself if auto-deploy is on. If not: Manual Deploy, Deploy latest commit.
4. Open `https://sakhi-bizz.onrender.com/api/health?full=1`. It should show `"database":"ready"`. If it shows `"old"`, part 1 is still missing.
5. When it is live, write "deployed" in the thread. I then check the public address from here.

## Part 4. Phone

Make an empty account first: Supabase, Authentication, Users, Add user, auto-confirm ticked. In the app tap "Use another account". Use invented names only. Then follow `reports/POCO_X6_PRO_DEVICE_TEST_REPORT.md` and send me the results and screenshots.

Leave the existing account as it is. "Empty this demo account" would delete its records for good.
