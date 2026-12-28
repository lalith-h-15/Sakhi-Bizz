# SakhiBiz Passport: complete product engineering report

2026-12-28

## 1. Executive summary

The app you sent could note one payment at a time from customers that were already invented in its database. A new user could not add a customer or an order, and there was no history, report or receipt. It is now a complete business book: she can report many events in one recording, check them, save them with one tap, and find them again in history, reports, receipts and customer statements, in Kannada, Hindi and English, starting from an empty account.

| What | Result |
|---|---|
| Code, on this computer | **PASS.** 524 unit, 101 database and 123 browser tests, types, lint and production build |
| Database on Supabase's own programs, on this computer | **PASS.** 20 of 20 checks, 12 of 12 tests |
| Real Sarvam and Gemini after this change | **NOT TESTED.** There are no keys on this computer |
| Your hosted Supabase and Render | **NOT TESTED.** Nothing was deployed and no production data was touched |
| A real phone | **NOT TESTED** |

**Verdict: PARTIAL.** The work is ready for you to install and test. It is not production-ready until the recording test in the checklist passes on your phone.

The most likely reason recordings failed online: Chrome labels its recordings `audio/webm;codecs=opus` and the app passed that label on to Sarvam. That the label was sent is proven. That Sarvam refuses it is reported by other public projects and not confirmed by me. The new version sends the plain label, and if the audio is still refused it converts the same recording to WAV and tries once more.

## 2. Original vision

SPEAK, UNDERSTAND, REVIEW, CONFIRM, SAVE, TRACK, REPORT, for tailors and members of self-help groups who run a business from home and would rather talk than fill in forms. The passport shows their own records honestly. It is not a credit score.

## 3. Initial architecture

Next.js 16 on one server, Supabase with eight tables and Row Level Security, Sarvam for speech, one Gemini model for meaning. Three pages. Money was whole paise, balances were computed, and writes went only through checked database functions. That core was sound and was kept. The full audit is in `01_INITIAL_AUDIT_AND_PLAN.md`.

## 4. Defect register

Found before the work began:

| ID | Severity | Defect | State | Shown by |
|---|---|---|---|---|
| D-01 | Critical | Recording label with codec sent to Sarvam | Corrected. Live proof is open | `sarvam.test.ts`, "a recording is never lost" |
| D-02 | Critical | One busy Gemini model loses the whole request | Corrected: second model, one try, and a form without AI | `gemini.test.ts`, "the second one answers" |
| D-03 | High | A failed recording cannot be sent again | Corrected | "a recording is never lost" |
| D-04 | High | One set of microphone settings, one message for every fault | Corrected | `reliability.spec.ts`, `device.spec.ts`, microphone check page |
| D-05 | Critical | Only one payment for each recording | Corrected: up to 40 events on a list | `book.test.ts`, `batch.test.ts`, passport journey |
| D-06 | Critical | No way to add a customer or an order | Corrected | Passport journey |
| D-07 | High | Reset puts invented customers in the account | Corrected: it only empties, and only named demo accounts | `demo-guard.test.ts` |
| D-08 | High | Every payment is dated today | Corrected: business date on every entry, India time | `dates.test.ts`, `book.test.ts` |
| D-09 | High | No history, search, reports, receipts, passport | Built | Database, unit and browser tests |
| D-10 | Medium | Sign-in limit for each address works only on Vercel | Corrected for Render. Live proof is open | `security-hardening.test.ts` |
| D-11 | Medium | Text tells people to use Vercel | Corrected in the app, README and settings example | Read |
| D-12 | Medium | One shared account, no sign-out | Corrected | Passport journey |
| D-13 | Medium | Limits are kept in one server's memory | Accepted. Right for one Render instance | Known limitation |
| D-14 | Low | Security header allows inline scripts | Accepted. Next.js needs it without further work | Known limitation |
| D-15 | Medium | Her words are kept without a time limit | Open. Your decision | Checklist, step 8 |

Found and corrected while testing the new version:

| ID | Severity | Defect | Correction |
|---|---|---|---|
| D-16 | Medium | Two expenses of the same amount but different kind were asked about as duplicates | The kind is compared too |
| D-17 | Medium | Searching a name found every entry of the same recording, because they share her words | Words are searched only for entries that were said alone |
| D-18 | Medium | A tap on the microphone was ignored without a sign while the list was changing. Seen only on Supabase's slower real sign-in | The button shows that it is waiting |
| D-19 | Low | The test imitation of Sarvam accepted any label, so it could not show D-01 | It now refuses what Sarvam is reported to refuse |

## 5. Root causes

- **Recordings:** the tests used an imitation that was more forgiving than the real service, and no browser recording had ever been sent to the real one.
- **One event at a time:** the schema of the AI answer had room for one payment, so everything else was turned away.
- **Dead end for a new user:** records could only come from the reset, so an empty account had no way forward.
- **No reports:** entries had no business date and expenses had no place, so a report had nothing to add up.

## 6. What changed

See the README for how it works. In short: new recording path with WAV fallback and retry, list of events and review screen, form without AI, customers, orders with due dates, order changes, completion and cancellation, expenses, other income, refunds, history, reports, five kinds of files, documents, passport, profiles, sign-out, microphone check, new phone design with five tabs.

`components/top-bar.tsx` and `components/use-language.ts` were replaced and removed. One dependency was added, `pdfkit`, for PDF files. No test was removed. Expectations were updated where the product now does something else on purpose, for example an unknown name is offered as a new customer instead of being refused.

## 7. Final architecture

See `SAKHIBIZ_ARCHITECTURE.md`.

## 8. Voice pipeline

States she can see, in her language: ready, waiting for permission, listening with seconds and a circle that follows her voice, turning voice into words, understanding, microphone blocked, missing or busy, recording failed, too short, service failed, no internet, recording kept with retry. Clips stop at 30 seconds, because Sarvam's direct service accepts no more. A clip is on the phone until she records again or leaves the page. It is not stored on the server.

Sarvam settings were not changed: `saaras:v4`, `codemix`, her chosen language.

## 9. AI extraction pipeline

The strict list schema, the resolver and the limits are described in the architecture document. **One addition you should know about: `gemini-3.5-flash-lite` is now a second model.** It is used only when `gemini-3.5-flash` is busy, at its limit or too slow. The first model was not changed.

Questions that are asked instead of guessed: who, which customer when names look or sound alike, which order, how much, more than is owed, business or personal, and "is this the same one again?".

## 10. Financial data model

- Every event is one row in `turns`, with her words. The money is in the tables that belong to it.
- Payment without an order: kept as an advance, and counted as received once.
- Smaller or cancelled order: the money on it becomes an advance again. Nothing is lost.
- Refund: comes out of money that customer really paid. On an order it lowers the price, so she does not suddenly owe it.
- Taking back: the entry stays, crossed out, with the reason. An entry that others depend on has to wait for those.
- "Money in minus money out" is received plus other income, less expenses and refunds. It is not called profit.

## 11. Database changes

One new migration, `20261229090000_business_book.sql`. The four earlier files were not touched. It adds columns, eight tables, guards and functions, sets business dates on old records from their old times, and deletes nothing. It was run on top of a database with real-looking records of the earlier version: every row count, balance and advance stayed the same, and the old screens' functions still worked.

Emptying a demo account no longer writes invented records. That is the only change in behaviour for the version that is online now, between your database step and your code step.

## 12. Security

Kept: Row Level Security, no direct writes, no service-role key, secure cookies, request limits, redaction of numbers, no private data in logs. Added: separate accounts, sign-out, isolation tests for all new tables, functions and files, type check of uploaded files from their content, downloads that nothing on the way may keep, protection from formulas in CSV files, address limit on Render. `npm audit` reports 0 known problems in the packages that are deployed.

## 13. Languages

Every text exists in Kannada, Hindi and English, checked by a test. A browser test walks through the whole journey in Kannada and in Hindi and fails if an English word is on the screen. Numbers, dates, PDF and CSV files follow her language. The translations were **not** read by a native speaker.

## 14. Reports

Today, yesterday, last 7 days, this and last week, month and year, any range, any month, back and forward. Weeks start on Monday. Each shows received, value of new orders, owed at the end of the period, expenses, refunds, other income, kinds of payments, by customer, by kind of expense and by day.

## 15. Receipts and files

Receipt, report, passport, history and customer statement as PDF. Report, history and statement also as CSV for Excel. Receipts have a number for each business (`SB-xxxxxx-0001`), keep it when downloaded again, and say that no bank has verified the payment. Samples are in `sample-files/`.

## 16. Mobile

Every page was measured at 320, 360, 412 and 768 pixels in three languages: nothing sticks out, everything to tap is at least 48 pixels high, every field has a name. Chrome's own check finds nothing against installing the app. This was desktop Chrome with a phone-sized screen, **not** a phone. Edge, Firefox and Safari were not run.

## 17. Performance

Measured on this computer with 5,000 entries in one account, database beside the app:

| Page or file | Time |
|---|---|
| Talk, Today, Customers, History, Reports of a year, Passport | 40 to 215 ms until the answer, 60 to 315 ms until ready |
| Search in 5,000 entries | 140 ms |
| Report of a year as PDF | 0.9 s |
| 5,000 entries as CSV | 4.4 s |
| First load | about 180 KB, compressed |
| Memory of the server | 150 to 210 MB |

On Render's free plan, with the database in another place, it will be slower. That was not measured.

## 18. Test results

See `SAKHIBIZ_COMPLETE_TEST_EXECUTION_REPORT.md`.

## 19. Known limitations

- Live speech, live AI, hosted database, Render and a real phone are not tested after this change.
- "Matched with a statement" cannot happen yet, because the app cannot import statements. The passport says so.
- An SHG attester has to be named in the database, and has no screen yet.
- Limits for requests are kept in memory: they start again with the app and count one server.
- Files use letters for English, Kannada and Hindi. Names in other scripts, such as Tamil or Telugu, do not show in PDF files.
- A PDF of the history holds the newest 500 entries, a CSV 5,000. The file says so when it is cut.
- A recording is kept only while the page is open. Closing it before the words arrive loses the recording, not the book.
- It needs the internet.
- The CSP allows inline scripts.

## 20. Deployment

Database first, then code. Exact steps and Render settings are in `GO_LIVE_STEPS.md`. The finished files were installed with `npm ci`, built and started with `npm start` and Render's variables on this computer: `/api/health` answered 503 without settings and 200 with them, and the full journey with its PDF files passed there.

## 21. Future improvements

In the order I would do them: live tests with ten real speakers, native check of the texts, a screen for SHG attesters, import of a bank or UPI statement, reminders for due orders, shared request limits, a stricter CSP.
