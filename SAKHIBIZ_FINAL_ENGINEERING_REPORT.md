# SakhiBiz: final engineering report

Date: 2026-12-28. Input: `sakhibiz-phase-4-1-recovery.zip`. The frozen Phase 3 baseline was not touched.

## Summary

**The code is ready for you to test with real services. It is not ready for a pilot or for production.**

- Every automated check passes: 119 unit, 59 database and 73 browser tests, types, lint and build.
- All 16 journey scenarios pass. They also pass with Supabase's own sign-in, API and database programs running locally.
- Two problems were found and fixed: the demo reset could have deleted a real user's records, and the mic button could not be stopped with a keyboard.
- Not checked by me: real Sarvam, real Gemini, your hosted Supabase project, human speech in any language, and a physical phone.

## Status

| Phase | Status | Why |
|---|---|---|
| 5.1 Sarvam | PARTIAL | Formats, limits and failures pass. The live service is BLOCKED here, and accuracy is NOT TESTED |
| 5.2 Supabase | PARTIAL | Passes on Supabase's programs run locally. Hosted project BLOCKED |
| 5.3 Whole journey | PARTIAL | 16 of 16 with stand-ins for Sarvam and Gemini. Everything real: BLOCKED |
| 5.4 Android | PARTIAL | Passes in desktop Chrome. Physical phone NOT TESTED |
| 5.5 Pilot readiness | PARTIAL | Documents written. Consent text needs legal review. Pilot not started |

Details are in the five `SAKHIBIZ_PHASE_5_*` files.

## Already there

Sign-in, recording, Sarvam, Gemini with a strict schema, questions, confirmation card, correct and cancel, saving, advances, Today, three languages, access rules, history, request limits and content security policy.

## What I changed

| File | Change |
|---|---|
| `supabase/migrations/20261228090000_demo_reset_guard.sql` | New. The demo reset works only for users you name |
| `components/talk.tsx`, `app/globals.css` | The mic button keeps the keyboard focus. Taps while busy are ignored |
| `supabase/verify.sql` | New. 15 read-only checks for your project |
| `tests/e2e/journey.spec.ts`, `tests/e2e/device.spec.ts` | New. 18 and 11 browser tests |
| `tests/db/demo-guard.test.ts` | New. 2 tests |
| `tests/hosted/supabase.test.ts`, `vitest.hosted.config.mts` | New. `npm run test:hosted`, for your development project |
| `tests/live/speech.test.ts`, `tests/live/recordings/README.md` | New. `npm run test:live:speech`, for your recordings |
| `tests/db/conversations.test.ts`, `tests/db/postgres.mjs`, `tests/e2e/fake-services.mjs`, `tests/unit/transcribe-route.test.ts`, `playwright.config.ts` | Extended for the above |
| `package.json` | Two new commands, and `test:live` now names its file. No dependency was added or updated |
| `README.md`, `.env.example`, `.gitignore` | New steps, setting names without values, and recordings kept out of Git |
| Six reports | New |

No access rule, lock, check or limit was weakened, and no existing test was removed or skipped.

## Commands and results

| Command | Before my changes | After, in a clean copy |
|---|---|---|
| `npm ci` | PASS, 0 vulnerabilities | PASS, 0 vulnerabilities |
| `npm run typecheck` | PASS | PASS |
| `npm run lint` | PASS | PASS |
| `npm test` | PASS, 117 | PASS, 119 |
| `npm run test:db` | PASS, 57 | PASS, 59 |
| `npm run test:e2e` | PASS, 44 | PASS, 73 |
| `npm run build` | PASS, as part of the browser tests | PASS |
| `npm run test:hosted` | Did not exist | PASS, 8, against the **local** Supabase. Hosted: BLOCKED |
| `npm run test:live` | Not run | BLOCKED, no key here |
| `npm run test:live:speech` | Did not exist | BLOCKED, no key and no recordings here |

The browser tests ran in installed Chrome, split into groups that ran at the same time. While I wrote the new tests, some of them failed. All but one of those failures were mistakes in the tests. The other was the keyboard problem.

## Live services

| Service | In this phase | Reported by you earlier |
|---|---|---|
| Sarvam | 0 requests, BLOCKED | One HTTP 200, synthetic English audio |
| Gemini | 0 requests, BLOCKED | One HTTP 200 with `gemini-3.5-flash`, one English sentence |
| Hosted Supabase | 0 requests, BLOCKED | Not tested |

## Security

| Check | Status |
|---|---|
| No keys in the source or in the files sent to the browser | PASS |
| No `.env.local` in the zip, and Git ignores it | PASS |
| Logs hold only error names, codes and statuses | PASS |
| Row Level Security, no direct writes, no access to another user's records | PASS, embedded and local Supabase |
| No double payments, also when requests arrive together | PASS |
| Money only in whole paise, calculated by the database | PASS |
| Demo reset limited to demo users | PASS, new |
| Request limits | PARTIAL. Counted per server instance, and reset when it restarts |
| Content security policy | PARTIAL. Inline scripts are still allowed, which Next.js needs without extra work |
| One shared demo password | Fine for a demo, not for real users |

## Known limits

No new customers or orders in the app, no undo after Confirm, no sign-out, no own accounts, no Memory screen, no spoken answers, no offline mode. One sentence cannot pay for two orders. The Kannada and Hindi texts were not read by a native speaker.

## Git

The zip has no Git history, so I could not check the branch or whether it was clean. I made no commit, pushed nothing and deployed nothing. You reported the branch `phase4-1-gemini-recovery`.

## What you need to do, in this order

1. The zip holds one folder, `sakhibiz`. Copy its contents over your recovery project, look at the changes with `git diff`, and commit on your branch if you agree. Your `.env.local` is not in the zip and stays as it is.
2. **Development Supabase project:** run the missing migrations, name the demo user, run `supabase/verify.sql`, then `npm run test:hosted`.
3. `npm run test:live` sends eight sentences to Gemini. It counts towards your daily limit.
4. Record Kannada, Hindi and mixed sentences, then run `npm run test:live:speech`.
5. Go through README's phone checklist on a real Android phone.
6. Ask a native speaker to read the Kannada and Hindi texts.
7. Before any pilot, decide about Gemini's free tier. Its terms allow human review and say not to send personal information.
