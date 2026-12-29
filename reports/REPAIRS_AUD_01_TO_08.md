# Repairs AUD-01 to AUD-08

Date: 2026-12-29. Built on `c2c31a1`, branch `feature/passport-150`. All records used are invented.

| Defect | What happens now | Where |
|---|---|---|
| AUD-01 High | A passport without "Money received" holds no amount received, not even in the lines about support. "What is left" is only shown when money received is ticked too, because together with the expenses it would tell the amount | `lib/passport-sign.ts` |
| AUD-02 High | 91 and a mobile number is no longer taken for a UPI reference. Both payments stay | `lib/statement.ts` |
| AUD-03 Medium | CASH, standing order numbers, account numbers and mandates no longer make payments disappear. Outside UPI and IMPS, lines are only copies when the day is the same too | `lib/statement.ts` |
| AUD-04 Medium | Phone, account and card numbers are hidden also with +91, spaces or dashes, in the text, the reference and the hidden mark | `lib/statement.ts` |
| AUD-05 Medium | With a status column, only finished payments are read. Every other word is listed as "failed or was not finished" | `lib/statement.ts` |
| AUD-06 Medium | `0000412345678901` and `UPI-412345678901` are the same payment as `412345678901`. The number is also found in the text when the bank's reference column holds something else | `lib/statement.ts` |
| AUD-07 Medium | Taking back a cancellation, a lower price or a refund restores the state of the order and puts its money on it again, as far as that money is still unused | migration file 5 |
| AUD-08 Medium | A report shows prices, orders and debts as they were at the end of its last day. Later changes no longer alter it | migration files 5 and 6 |

## What this means for reports

An order from December that is cancelled in January stays in the sales of December, and is not subtracted in January. A report over both months does not count it. An entry that was taken back as a mistake still disappears everywhere.

## Tests on the repaired code

| Command | Result |
|---|---|
| `npm run typecheck`, `npm run lint` | no errors, no warnings |
| `npm test` | 1,178 of 1,178 |
| `npm run test:db` | 149 of 149 |
| `npm run test:e2e` | 148 of 148, in three parts (49 + 53 + 46). Speech, AI and sign-in are imitated |
| `npm run test:hosted` | 13 of 13, on Supabase's own programs in local containers, not on a hosted project |
| `supabase/verify.sql` | 23 of 23, on the same |

New: `tests/db/repairs.test.ts`, `tests/db/money-model.test.ts` (random books, also for past days and for late take-backs), `tests/e2e/repairs.spec.ts`, and cases in `statement.test.ts` and `passport-sign.test.ts`. No existing test was made weaker. Two lists of expected names and counts grew by one: one new database function, one new line in `verify.sql`.

## Still open

- AUD-09 to AUD-12 (Low) were not part of this repair.
- No real bank or UPI file was available.
- A 12-digit account number in the reference column looks like a UPI reference. Two payments of the same amount to it in two different files can still be taken for one. In one file they are kept apart when more than five days lie between them.
- The new Kannada and Hindi line on the passport page needs a native speaker, like the others.
- Real speech, real AI, the live site and the phone are not tested.
