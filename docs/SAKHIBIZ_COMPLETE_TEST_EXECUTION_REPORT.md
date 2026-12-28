# SakhiBiz Passport: complete test execution report

All results are from 2026-12-28, on this computer, with the final code. All suites were run once more between 15:52 and 15:55 UTC with the same result: `reports/INTEGRATION_TEST_REPORT.md`.

## 1. Kinds of evidence

| Kind | What it means | Result |
|---|---|---|
| Local, own code | Types, lint, build | PASS |
| Unit | 524 tests, 17 files | 524 PASS, 0 fail, 0 skipped |
| Database | 101 tests on a real, temporary PostgreSQL 17 | 101 PASS |
| Local Supabase | Supabase's own PostgreSQL 17.6, sign-in (GoTrue 2.182.1) and API (PostgREST 13.0.7) on this computer | `verify.sql` 20 of 20, hosted suite 12 of 12 PASS |
| Browser | 123 tests in Chrome on a phone-sized screen, production build, real PostgreSQL. **Sarvam, Gemini and Supabase sign-in are imitations** | 123 PASS |
| Hosted Supabase | Your project | NOT TESTED |
| Live Sarvam, live Gemini | Real services | NOT TESTED: no keys here |
| Render | Your address | Only the earlier version is online. This version NOT TESTED there |
| Physical phone, Edge | | NOT TESTED |

Every single test with its file and result is in `evidence/all-tests.csv`. The browser tests ran in six groups, some of them at the same time on separate databases: 15, 24, 26, 25, 15 and 18.

## 2. The journey you asked for

`tests/e2e/passport.spec.ts`. Screenshots are in `screenshots/`.

| # | Test | Category | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|
| 1 | New account | Browser | Welcome, no invented record on any page | Same | PASS | 01, 02 |
| 2 | Record five events | Browser | 5 separate entries: 500, 1,000, 800, 200, 300 | Same | PASS | 03, 04, 05 |
| 3 | Nothing saved before the tap | Database read | 0 payments | 0 | PASS | Journey test |
| 4 | Reload with an open list | Browser | List still there | Still there | PASS | Journey test |
| 5 | Correct an amount | Browser | 1,000 becomes 1,100, others stay | Same | PASS | Journey test |
| 6 | Save all | Browser | 5 entries saved | 5 | PASS | 06 |
| 7 | Part payment | Browser | Meena owes 800, pays 300, owes 500 | Same | PASS | 07 |
| 8 | Unclear name "Laxmi" | Browser | Question, clear entry can be saved alone | Same | PASS | 08 |
| 9 | Figures of today | Browser | Received 2,250, orders 800, owed 500, spent 240 | Same | PASS | 09 |
| 10 | Older day | Browser | Entry of yesterday only in yesterday | Same | PASS | 10 |
| 11 | Empty and impossible periods | Browser | Helpful text, no error page | Same | PASS | Form test |
| 12 | Search and detail | Browser | 2 entries for Meena, with her words | Same | PASS | 12, 13 |
| 13 | Receipt | Browser | A real PDF with a number | Same | PASS | 23, 24, `sample-files/` |
| 14 | Report files | Browser | PDF, and CSV with 2250 | Same | PASS | `sample-files/` |
| 15 | Take back an expense | Browser | Spent 240 becomes 200, entry stays visible | Same | PASS | Journey test |
| 16 | Another account | Browser | 404 for page, receipt and file, empty history | Same | PASS | Journey test |
| 17 | Sign out | Browser | Pages closed | Closed | PASS | Journey test |
| 18 | Whole way in Kannada | Browser | No English word on 8 pages and the talk journey | None | PASS | 18, 19, 20 |
| 19 | Whole way in Hindi | Browser | No English word on 8 pages and the talk journey | None | PASS | 21, 22 |

This journey also passed on Supabase's own programs (10 of 11 tests at first. The eleventh showed defect D-18 and passed after the correction).

## 3. By subject

| Subject | Expected | Result | Evidence |
|---|---|---|---|
| Microphone blocked, missing, busy | Own message, way to check, mic released | PASS | `device`, `reliability`, screenshot 17 |
| Permission left open or cancelled | Late yes records nothing | PASS | `reliability` |
| Format refused | Same clip sent again as WAV | PASS (imitation) | `passport` |
| Service down, no internet | Recording kept, sent again | PASS (imitation) | Screenshot 16 |
| Browser names no format | It chooses, the recording arrives | PASS | `reliability` |
| Stops before 30 seconds, no open mic after 10 recordings | Same | PASS | `audio`, `device` |
| Two, five and ten events, different customers and dates | Separate entries | PASS | `batch`, `book` |
| Personal expense | Asked, not counted as business | PASS | `passport` |
| Similar names | Never joined without asking | PASS | `batch`, `resolve` |
| First AI model busy | Second answers, never a third request | PASS (imitation) | `gemini`, `passport` |
| No AI at all | Form works | PASS | `passport`, screenshot 14 |
| Phone numbers | Never reach the AI | PASS | `payment`, `money-and-privacy` |
| Double tap, lost answer, two phones, 8 requests at once | Saved once | PASS | `book`, `payments`, `passport` |
| Overpayment, wrong ids, changed balance | Refused, new figures shown | PASS | `payments`, `book` |
| Refund, smaller order, cancelled order | Money never lost or counted twice | PASS | `book` |
| Dates around midnight, month and year ends | India time | PASS | `dates`, `upgrade` |
| Script and SQL in names | Only text | PASS | `security` |
| Forged session, other website, bad and oversized requests | Refused | PASS | `security`, `book-routes` |
| Wrong file type and size | Refused | PASS | `book-routes`, `passport` |
| Formula in a CSV name | Made harmless | PASS | `files` |
| Upgrade of a database in use | No row or figure changes | PASS | `upgrade` |
| Emptying an account that is not a demo account | Refused | PASS | `demo-guard` |
| 320, 360, 412, 768 pixels, 3 languages, 10 pages | Fits, 48-pixel targets, named fields | PASS | `passport` |
| Start as on Render | Health 503 then 200, journey passes | PASS | Section 20 of the engineering report |

## 4. Failures on the way

Honest record of what failed before the final run:

- D-16 to D-18 in the defect register were found by these tests and corrected in the app.
- Eight older browser tests expected the earlier product, for example "I do not know Radha" or the old limit of 500 characters. They now expect the new behaviour. None was removed.
- Two older tests relied on records that something else had left. They now make their own. Others only follow new button names.
- The older tests of the first upload could not have found D-01, because their imitation of Sarvam accepted everything.

## 5. What remains open

| Open | Why it matters | Who |
|---|---|---|
| Real recording on a phone to Sarvam | Decides if D-01 is really solved | You, checklist step 4 |
| Real Gemini with several events | How well it understands spoken Kannada and Hindi | You, step 5 |
| Hosted migration, `verify.sql` | Your project may differ from this computer | You, step 2 |
| Native reading of the texts | Tone and mistakes | Kannada and Hindi speakers |
| Edge, POCO X6 Pro | Asked for, and not possible here | You, step 4 |

The screenshots were taken by the browser tests from the running app. The records in them were entered through the app during those tests.
