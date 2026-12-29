# Database and migration report

Date: 2026-12-29. **On your live database: BLOCKED. Nothing was run there by me.** Here: PASS.

## Order of the files

| # | File in `supabase/migrations` | Adds |
|---|---|---|
| 1 to 4 | `20261227120000` to `20261228150000` | Payments, conversations, demo guard, taking back |
| 5 | `20261229090000_business_book.sql` | Orders, expenses, refunds, receipts, reports |
| 6 | `20261230090000_catalogue_statements_reviews.sql` | Everything below |

File 6 needs file 5. Each runs once. If one stops with an error, nothing of it was changed. There is only this one set of files. Do not combine it with another "final" file.

## What file 6 changes

- New tables: `catalogue_items`, `catalogue_prices`, `statement_imports`, `statement_rows`, `reconciliations`, `shares`, `share_items`, `reviews`, `passports`, `audit_events`, `private.reviewers`.
- New columns: business type, home, way of entry and practice in `profiles`; item, quantity and list price in `orders`.
- It deletes no record and changes no amount.

## Row Level Security

It is on for all 25 tables. The only policies let a signed-in user read their own rows. Nobody writes to a table directly. All changes go through functions that take the user from the session. The only function open to visitors is `passport_check`, which answers for one passport code.

## Before and after

`supabase/status.sql` only reads. Run it before and after and compare. In the upgrade test, a database with records of file 4 was brought to file 6: every count and every figure stayed the same (`tests/db/upgrade.test.ts`). The figures of your live database are not known to me. The numbers in `docs/GO_LIVE_STEPS.md` are the ones from 2026-12-28.

Backup: export the tables or check the backups of Supabase before step 2. That is your step.

## Verification

| Check | Result |
|---|---|
| 126 database tests on PostgreSQL | PASS |
| All six files on Supabase's own programs (postgres 17.6.1, gotrue 2.182.1, postgrest 13.0.7) in a container here | PASS |
| `verify.sql` there | 22 of 22 PASS |
| `npm run test:hosted` there | 13 of 13 PASS |
| `make-reviewer.sql` there | PASS, a code was given |
| The same on your Supabase project | BLOCKED, `docs/GO_LIVE_STEPS.md` part 1 |

**Going back:** redeploy the older code and leave the database as it is.
