# Supabase migration

Date: 2026-12-28. Times are UTC unless they say otherwise.

**Status of the live database: BLOCKED. The migration was not run by me, and I do not know whether it was run by someone else.**

Blocker: you chose to do the steps in Supabase yourself, so I have no access to the project. **The new code is online, so this matters now:** without the migration, nothing can be saved there. After the next deployment, `/api/health?full=1` answers the question from outside. Everything below marked "rehearsal" happened on a temporary database on this computer, not on yours.

## What is known about the live database

| Question | Answer |
|---|---|
| Is the migration applied? | Not known. `supabase/status.sql` answers it in one run: line "file 5, business_book" |
| Counts before | You reported 4 customers, 25 aliases, 5 orders, 2 turns, 2 payments, 2 allocations, 0 ledger events, 0 conversations, 5 order balances, 0 unused advances. I did not verify them. They are exactly the invented records that the old "reset demo" made |
| Counts after | Open |
| 20 checks | Open |
| Backup | Open. The guide asks for it before the change |

## Rehearsal, 15:50 and later

PostgreSQL 17 with the first four migrations and records that give the same ten counts. Then file 5, then all checks.

| What | Before | After |
|---|---|---|
| customers | 4 | 4 |
| aliases | 25 | 25 |
| orders | 5 | 5 |
| turns | 2 | 2 |
| payments | 2 | 2 |
| payment_allocations | 2 | 2 |
| ledger_events | 0 | 0 |
| conversations | 0 | 0 |
| order_balances | 5 | 5 |
| unused_advances | 0 | 0 |
| batches | not there yet | 0 |
| cash_entries | not there yet | 0 |
| refunds | not there yet | 0 |
| refund_parts | not there yet | 0 |
| receipts | not there yet | 0 |
| evidence_records | not there yet | 0 |
| profiles | not there yet | 0 |
| money received, in paise | 80000 | 80000 |
| order totals, in paise | 890000 | 890000 |
| still owed, in paise | 810000 | 810000 |
| payments without their own turn | 0 | 0 |
| file 1, payment_journey | applied | applied |
| file 2, conversations_and_advances | applied | applied |
| file 3, demo_reset_guard | applied | applied |
| file 4, reversals | applied | applied |
| file 5, business_book | NOT applied | applied |

Every old count and sum is the same. Seven new tables were added to this list, all empty. The upgrade tests in `tests/db/upgrade.test.ts` also check each customer's balance and the old functions.

## The 20 checks

| # | Check | Rehearsal | Live |
|---|---|---|---|
| 1 | all 15 tables exist | PASS | NOT TESTED |
| 2 | row level security is on for every one of them | PASS | NOT TESTED |
| 3 | the only policies let a signed-in user read their own rows | PASS | NOT TESTED |
| 4 | signed-out visitors cannot read any table | PASS | NOT TESTED |
| 5 | nobody can write to a table directly | PASS | NOT TESTED |
| 6 | all functions exist | PASS | NOT TESTED |
| 7 | signed-out visitors cannot call any function | PASS | NOT TESTED |
| 8 | every function pins its search path | PASS | NOT TESTED |
| 9 | the private helpers are closed to the app | PASS | NOT TESTED |
| 10 | the views follow the reader's own access rules | PASS | NOT TESTED |
| 11 | every money column is a whole number of paise | PASS | NOT TESTED |
| 12 | the guards for allocations, history, refunds and orders are switched on | PASS | NOT TESTED |
| 13 | one turn can only ever have one payment | PASS | NOT TESTED |
| 14 | no constraint or index was left unfinished | PASS | NOT TESTED |
| 15 | demo reset is limited to named demo users | PASS | NOT TESTED |
| 16 | an entry can be taken back only once, and only with a reason | PASS | NOT TESTED |
| 17 | the private helpers cannot be called directly either | PASS | NOT TESTED |
| 18 | one event on a review list can only be saved once | PASS | NOT TESTED |
| 19 | only the owner of the database names who may confirm for a group | PASS | NOT TESTED |
| 20 | the test records cannot be made here | PASS | NOT TESTED |

The same 20 also passed earlier today on Supabase's own PostgreSQL image (17.6.1.054).

## What the migration does and does not do

- One transaction. An error before its end leaves nothing behind.
- It adds columns, tables, guards and functions. It deletes no record. It sets the business date of old records from their old time.
- Run a second time, it stops with "already exists" and changes nothing.
- `confirm_turn()`, the rule of one payment for each turn, and the rules against double allocation stay in place. The database tests cover them.
- One behaviour changes for the version that is online now: "reset demo" empties the account and no longer writes invented records. Nobody should tap it on the live account.

## If something goes wrong

| When | What to do |
|---|---|
| Error message | Do not repeat it. Run `status.sql`. If file 5 says "NOT applied", nothing was changed. Send me the message |
| Connection lost | Do not repeat it. Run `status.sql` and look at file 5 |
| Applied, but a check is not PASS | Do not run the migration again. Send me the line. It needs a small, separate correction |
| Counts differ from before | Stop. Do not deploy. Send me both results |

## Files

| File | SHA-256 |
|---|---|
| `supabase/status.sql` | `512e045752fd3a0bba466304793804b38a7442f0dccf7372c81bd20f69b07fa0` |
| `supabase/migrations/20261229090000_business_book.sql` | `c92b69d92c5ed75ec45771aaf06070ce895cccf121637ccb890706956a00a77a` |
| `supabase/verify.sql` | `2858a40e85cce9d02a8223060f99c79d40b2783ed9052320a3453776ff216975` |

Exact steps: `docs/GO_LIVE_STEPS.md`, part 1.
