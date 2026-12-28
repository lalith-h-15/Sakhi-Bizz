# Source audit

Date: 2026-12-28. Times are UTC unless they say otherwise.

**Status: COMPLETE WITH LIMITATIONS.** Everything I can reach was inspected. Your Windows folder and the private side of your GitHub account cannot be reached from here.

## Which source is the right one

| Place | What is known | Compared? |
|---|---|---|
| `sakhibiz-passport.zip` in this project | The newest complete source I have. Made on 2026-12-28 from the ZIP you uploaded | Yes, this is the base of all reports |
| Windows folder `…\sakhibiz-passport-work\sakhibiz-passport` | Not readable from here. Your list matches this version: 17 test files with 524 tests, 6 with 101, `/api/health` present | **No.** The matching numbers suggest that it is this ZIP plus the SQL file. That is not proof |
| GitHub `lalith-h-15/Sakhi-Bizz` | Not connected to this project, so I did not read it | **No** |
| `https://sakhi-bizz.onrender.com` | `/api/health` answers 404, so an earlier version is online | Yes, from outside |

Until the comparison is made, use the ZIP as the authoritative source. The commands in `docs/GO_LIVE_STEPS.md`, part 2, compare your folder with it and show every different file **before** anything is pushed.

## The file SAKHIBIZ_FINAL_LIVE_MIGRATION.sql

It is not in the ZIP, and I cannot see it. What can be said:

| | Bytes | Lines |
|---|---|---|
| `supabase/migrations/20261229090000_business_book.sql` | 66,223 | 1,127 |
| `supabase/verify.sql` | 5,595 | 46 |
| Both together | 71,818 | 1,173 |
| Your file, as you described it | 72,634 | 1,186 |

The difference is 816 bytes and 13 lines. Comments between the two parts would explain it, but I have not verified that. I therefore recommend the two files in the ZIP, which were tested here.

## What was inspected

| Subject | Finding |
|---|---|
| Structure | Next.js App Router in `app/`, screens in `components/`, rules in `lib/`, database in `supabase/`, tests in `tests/` |
| Packages | Lockfile present. `npm audit --omit=dev`: 0 known problems |
| Settings used by the server | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DEMO_EMAIL`, `SARVAM_API_KEY`, `GEMINI_API_KEY`. `NODE_VERSION` is for Render. None starts with `NEXT_PUBLIC_` |
| Sign-in | On the server, HttpOnly cookies, checked in every page and route |
| Migrations | Five files, run in the order of their names. The fifth is the one that is open on your live database |
| Money | Whole paise, worked out in PostgreSQL. No sum comes from the AI |
| Speech and AI | Sarvam `saaras:v4` codemix. Gemini `gemini-3.5-flash`, then `gemini-3.5-flash-lite` once. Unchanged |
| Installing on a phone | Manifest, icons and full screen are present. No offline mode |
| Render | No `render.yaml`. The settings are made in the dashboard |
| Secrets | None in the source or in the files that go to the browser |

## Difference from your description

**Reading UPI statements (CSV) does not exist in the app.** Your description lists it as part of the core. The evidence level "matched with a statement" is there, but nothing can set it, and the passport says so. I did not build it, because your rules allow changes only for a defect or for deployment. It is listed as pending work in the master report.
