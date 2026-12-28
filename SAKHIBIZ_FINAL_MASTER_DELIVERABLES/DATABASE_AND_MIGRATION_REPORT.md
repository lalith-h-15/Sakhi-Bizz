# Database and Migration Report

**Engine Verified:** Embedded `PostgreSQL 17.12` (`83/83` tests passed, exit code `0`).
**Hosted Supabase:** **BLOCKED** (no hosted development project credentials provided in this environment).

## Sequential Migration History

1. `supabase/migrations/20261227120000_payment_journey.sql` (Phase 2) â€” `customers`, `aliases`, `orders`, `turns`, `payments`, `payment_allocations`, `order_balances`, RLS, core RPCs.
2. `supabase/migrations/20261227180000_conversations_and_advances.sql` (Phase 3) â€” `private` schema, `conversations`, `ledger_events`, `unused_advances`, `check_allocation` & `keep_history` triggers, multi-turn conversation RPCs, FIFO advance allocation.
3. `supabase/migrations/20261228090000_demo_reset_guard.sql` (Phase 5) â€” `private.demo_users` table (RLS enabled, all privileges revoked), moves `reset_demo_data()` to `private`, restricts `public.reset_demo()` to explicitly named demo users (`42501`).
4. `supabase/migrations/20261228150000_reversals.sql` (Phase 6) â€” `turns.status` adds `'reversed'`, `payment_allocations.voided_at`, `ledger_events.reason` & `one_reversal_per_turn` partial unique index, updated `order_balances`/`unused_advances`/`check_allocation`, `saved_entry()`, `recent_entries()`, atomic `reverse_turn()` with lock-protected snapshot validation & post-reversal sum verification.

## Automated Database Test Evidence (`npm run test:db`)

- `tests/db/conversations.test.ts`: **34 passed** (includes Phase 2 â†’ 3 â†’ 5 upgrade)
- `tests/db/reversals.test.ts`: **24 passed** (includes Phase 5 â†’ 6 upgrade, 10-way concurrent reversal, deadlock safety, `advance_in_use` blocking)
- `tests/db/payments.test.ts`: **23 passed** (includes RLS, `search_path=""`, 25-function privileges, concurrency)
- `tests/db/demo-guard.test.ts`: **2 passed** (non-demo user rejection, private schema isolation)
- **Total:** **83/83 passed**, exit code **`0`**, `17.85s`.

## `supabase/verify.sql`

Updated in Phase 6 to perform **17 read-only checks** covering all **25 functions** (all public and private helpers, including the 5 previously omitted helpers flagged as OBS-01 in Phase 5).
