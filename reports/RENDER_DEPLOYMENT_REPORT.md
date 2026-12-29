# GitHub and Render

Date: 2026-12-28. Times are UTC unless they say otherwise.

**Status: COMPLETE WITH LIMITATIONS.** You pushed and deployed the Passport version. The repairs of this evening are on a branch and are **not online yet**.

## What is online now

Checked from outside between 16:38 and 16:51:

| Check | Result |
|---|---|
| Address | `https://sakhi-bizz.onrender.com` |
| Version | GitHub `main`, commit `7cf4b26`, pushed at 16:26. 11 of the 12 script and style files of the sign-in page are identical, byte for byte, to my own build of that code. One file has another name |
| `/api/health` | 200, `{"ok":true}`. All five settings are present |
| All seven pages without a session | Lead to the sign-in page |
| `/api/turns` without a session | 401 |
| HTTP | Moves to HTTPS |
| Sign-in page in Chrome | 2.2 s, no error, nothing sticks out at 360 pixels, Hindi and English switch |
| The same on a slow line (400 kbit/s) | 5.2 s |
| Render logs, sign-in, saving | Not visible to me |

## GitHub

`main` holds the ZIP of 15:57 exactly. Only the line ends of two CSV samples differ. I read the public repository without an account. I cannot push to it, because the only GitHub access here belongs to the account that you told me not to use. The branch comes as a file: `GO_LIVE_STEPS.md`.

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

## After the next deployment

Open `/api/health?full=1`. It shows the commit and `"database":"ready"`. If it shows `"old"`, the fifth migration was not run. Write "deployed" in the thread and I check from here.
