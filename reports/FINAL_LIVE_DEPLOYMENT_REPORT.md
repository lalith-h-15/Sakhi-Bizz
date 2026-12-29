# Live deployment report

Date: 2026-12-29. **Status: BLOCKED.** You decided to do Supabase, GitHub and Render yourself, and no access to them was used.

| Item | State |
|---|---|
| Address | https://sakhi-bizz.onrender.com |
| Online now | The older version. The live site still runs `main` 7cf4b26. `/api/health?full=1` answers `{"ok":true}` without a version (2026-12-29, 07:00 UTC), which is what the old code does. |
| At 06:59 UTC | The address answered 502 once, then 200 from 07:00 on. This fits a sleeping free server that is waking up |
| New code | Branch `feature/passport-150` in `sakhibiz-150.bundle`. NOT pushed |
| Database files 5 and 6 on the live project | NOT confirmed |
| `PASSPORT_SIGNING_KEY` in Render | NOT set. Without it everything works except signed passports |
| Live Sarvam, Gemini, sign-in, saving | NOT TESTED |

## What unblocks it

`docs/GO_LIVE_STEPS.md`: 1. database, 2. push and merge, 3. one new setting in Render, 4. open `/api/health?full=1`. It must show the commit, `"database":"ready"` and `"signedPassports":true`. After that the public part can be checked from here. The signed-in part needs you or your tester.

Limits after deployment: the free server sleeps and needs up to a minute for the first visit. Request limits start again after a restart.
