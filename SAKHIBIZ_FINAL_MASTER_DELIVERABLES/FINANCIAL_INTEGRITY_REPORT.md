# Financial Integrity Report

- **Money representation:** Integer paise (`bigint`) everywhere.
- **Derived balances:** `order_balances` and `unused_advances` views exclude `voided_at is not null` payments and allocations.
- **Explicit confirmation:** Zero financial rows created before `Confirm` is tapped and `confirm_turn()` succeeds.
- **Idempotency & Concurrency:** `payments.turn_id` unique; `one_reversal_per_turn` partial unique index on `ledger_events`; fixed lock order `conversation â†’ turn â†’ payments â†’ order`; verified by 10-way concurrent payment, advance, and reversal DB tests (`83/83 passed`).
- **Over-allocation prevention:** `private.check_allocation()` trigger rejects allocations exceeding payment or order total (`23514`).
- **Non-destructive reversals (Phase 6):** `reverse_turn()` marks `turns.status = 'reversed'`, sets `voided_at`, appends `'reversed'` event with mandatory `reason`, checks `expected` balance/advance atomically after locks, blocks `advance_in_use`, and verifies post-reversal arithmetic.
- **Audit immutability:** `private.keep_history()` trigger blocks `UPDATE`/`DELETE` on `ledger_events` (`42501`).
