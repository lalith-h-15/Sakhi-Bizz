# GitHub and Render

Date: 2026-12-28. Times are UTC unless they say otherwise.

**Status: BLOCKED. This version is not deployed.** You chose to do GitHub and Render yourself. I pushed nothing and changed nothing there.

## What is online now

Checked from outside at 15:51 to 15:52:

| Check | Result |
|---|---|
| Address | `https://sakhi-bizz.onrender.com` |
| `/sign-in` | 200 |
| `/api/health` | **404. This route exists in the new version, so the old version is still online** |
| HTTP | Moves to HTTPS (301) |
| `/api/turns` without a session | 401, `signed_out` |
| Security headers | Content policy, no framing, no type guessing, referrer and permissions policy are present |
| Waking up | About 15 seconds on a first visit at 14:24. Once a 502 while it was waking, at 15:47 |
| Render logs | Not visible to me |

## GitHub

Repository `lalith-h-15/Sakhi-Bizz` is not connected here, so its branch, last commit and difference from the ZIP are **not verified**. The guide compares first and then pushes without force. I tried the same kind of commands on a copy of the version that was prepared for the first deployment: 110 files added, 63 changed, 2 removed (`components/top-bar.tsx`, `components/use-language.ts`), and the result was identical to the ZIP. The Windows commands themselves could not be run here.

## Settings

| Setting | Value |
|---|---|
| Build | `npm ci && npm run build` |
| Start | `npm start` |
| Health check path | `/api/health` |
| Plan, region | Free, Singapore, as you chose |
| `NODE_VERSION` | `22.24.0` |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DEMO_EMAIL`, `SARVAM_API_KEY`, `GEMINI_API_KEY` | Already in your service, if you have not changed them. There is no new one |
| Must not be there | `SAKHIBIZ_E2E_MODE`, `SARVAM_BASE_URL`, `GEMINI_BASE_URL`, `HOSTED_…` |

`/api/health` answers 503 while one of the five settings is missing, so Render keeps the old version running.

Earlier today the ZIP was installed with `npm ci`, built and started with these commands and Render's variables on this computer. Health went from 503 to 200, and the full journey passed.

## Order

**Database first, then code.** The old code works on the new database. The new code does not work on the old one.

## After the deployment

Write "deployed" in the thread. I then check health, headers, closed routes, HTTPS and the sign-in page, and update this report. Signing in and real speech are part of the phone test.
