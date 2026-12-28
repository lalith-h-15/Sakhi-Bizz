# Financial Integrity Report

**Status:** **PASS** (83/83 database tests against `PostgreSQL 17.12`, exit code `0`, `19.51s`).

- All monetary values stored as integer paise (`bigint`).
- Derived balances (`order_balances`, `unused_advances`) exclude `voided_at is not null` rows.
- Zero financial rows created prior to explicit user `Confirm`.
- Double-click, retry, and 10-way concurrent confirmations save exactly 1 payment (`payments.turn_id` unique + row locks).
- Over-allocation blocked by `private.check_allocation()` trigger (`23514`).
- Non-destructive reversals (`reverse_turn()`) lock `turn â†’ payments â†’ order`, verify `expected` snapshot atomically inside the transaction, block `advance_in_use`, enforce `one_reversal_per_turn`, append immutable `ledger_events` row, and verify post-reversal arithmetic.
- Audit trail immutability enforced by `private.keep_history()` trigger (`42501`).
