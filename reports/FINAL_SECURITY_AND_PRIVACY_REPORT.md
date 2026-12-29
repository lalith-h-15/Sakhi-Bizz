# Security and privacy report

Date: 2026-12-29. Reference: OWASP ASVS 5.0, used as a list of topics. This is no certification and no outside audit. Tests ran here, not on the live site.

| Topic | How it is done | Shown by |
|---|---|---|
| Sign-in | Supabase Auth, session in an HttpOnly cookie, checked on every page and address | `reliability.spec.ts`, `test:hosted`, real sign-in with Supabase's own programs |
| Access to records | Row Level Security, functions take the user from the session | `verify.sql` 2 to 9, E2E-H |
| Roles | A reviewer is named by the owner of the database, has an own side, and sees only what was shared | `passports.test.ts`, E2E-F |
| Consent | Asked before a file is kept, a bill goes to Gemini, entries are shared and a passport is signed | `record-routes.test.ts` |
| Uploads | Type read from the content, size limits while reading, always sent back as a download | `files.test.ts`, `book-routes.test.ts` |
| CSV | Read as plain text. Files from the app never start a cell with a formula | `statement.test.ts`, `files.test.ts` |
| Keys | Only on the server. The signing key never reaches the browser, only the public key | `record-routes.test.ts` |
| Private numbers | Phone and account numbers are taken out before text goes to Gemini and before a statement line is saved | `payment.spec`, `statement.test.ts` |
| Logs | A kind of error or a status. No words, names, amounts or keys | `record-routes.test.ts` SEC-12 |
| Dependencies | `npm audit --omit=dev`: 0 known problems | run on 2026-12-29 |

## The 12 required cases

| # | Case | Result | Test |
|---|---|---|---|
| 1 | A cannot open B's records | PASS | E2E-H, `book.test.ts`, SEC-1 |
| 2 | A reviewer cannot open what was not shared | PASS | SEC-2, `passports.test.ts` |
| 3 | A reviewer cannot change the owner's records | PASS | `payments.test.ts` (no direct writes), `passports.test.ts` (writes go to `reviews` only) |
| 4 | Documents of others stay closed | PASS | `book.test.ts`, `passports.test.ts` |
| 5 | No passport for someone else or with figures from the browser | PASS | SEC-5 |
| 6 | Personal entries are not in shared passports | PASS | SEC-6 |
| 7 | Consent can be taken back | PASS | SEC-7, `passports.test.ts` |
| 8 | A changed document fails | PASS | SEC-8, E2E-G |
| 9 | Ended and expired ones say so | PASS | SEC-9, E2E-G |
| 10 | Broken uploads are refused | PASS | SEC-10, E2E-C2 |
| 11 | Limits on requests | PASS | SEC-11 |
| 12 | Errors reveal nothing | PASS | SEC-12 |

## Found and repaired in this round

D-27: a phone or account number inside a payer's name, taken from the description, was saved unmasked. It is masked now.

## Remaining risks

- The limits on requests are in the memory of one server and start again when it restarts.
- The content policy allows inline scripts, which Next.js needs here.
- On Gemini's free plan Google may use what is sent. Use invented data until that is decided. How long her words are kept is also still to be decided.
- Keys that were pasted in a chat earlier should be replaced.
- If the signing key is lost or changed, keep its public key in `PASSPORT_OLD_PUBLIC_KEYS`, or older passports can no longer be checked.
- Whoever has a passport's code can see its content until it is ended or runs out. The page tells her so.
