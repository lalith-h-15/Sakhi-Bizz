# Implementation report

Date: 2026-12-29. Branch: `feature/passport-150`, on top of `repair/voice-and-readiness` and `main` 7cf4b26.

**Result: PARTIAL.** All 150 requirements are built into the one existing app. 142 pass automated tests here. 8 need something outside this workspace (real speech and AI, a phone, native speakers). Nothing of it is online yet.

## Architecture

One Next.js server on Render, Supabase for sign-in and PostgreSQL, Sarvam for speech, Gemini for words and bills. Details: `docs/SAKHIBIZ_ARCHITECTURE.md`. The rule behind it: the AI interprets, the entrepreneur confirms, the database calculates, reviewers attest only what they opened, and a signature protects the document.

## New in this branch

| Module | Screens | Code |
|---|---|---|
| Price list with history, units, groups | `/products` | `lib/catalogue.ts` |
| Bank and UPI files: preview, columns, problems, duplicates, consent | `/statements/new` | `lib/statement.ts` |
| Matching with reasons and doubts, undecided list | `/statements`, `/statements/[id]` | `lib/matching.ts`, `lib/row-choice.ts` |
| Dashboard: items, groups, quantity, average, cash and digital, trend, comparison, observations | `/reports` | `lib/analysis.ts` |
| Bill photo to expense | `/bill` | `lib/receipt-reader.ts` |
| Signed passport as PDF and JSON, QR, public check, withdraw | `/passport`, `/verify` | `lib/passport-sign.ts` |
| Sharing with a group reviewer, and the reviewer's own side | `/share`, `/review` | `components/reviewer.tsx` |
| What was done, one question at a time, practice accounts and files | `/activity`, `/assist`, `/samples` | `lib/samples.ts` |

## Kept as it was

Voice, review list, single payments, customers, orders, advances, refunds, taking back, receipts, history, reports, PDF and CSV files. The older browser tests still pass. Changes in them follow intended changes: Reports now opens on this month, and the summary without a signature moved into its own section.

## Limits

- Statement files: CSV only, up to 2,000 lines and 1 MB. The reader was tested with invented files and common column names, not with real files of each bank.
- No connection to a bank or UPI app, no use without internet, no W3C credential, no forecast, no credit score.
- Accounts and reviewers are created by the owner of the database.
- Request limits are kept in the memory of one server.
- A passport proves that the document was not changed. It does not prove that every sale took place.
