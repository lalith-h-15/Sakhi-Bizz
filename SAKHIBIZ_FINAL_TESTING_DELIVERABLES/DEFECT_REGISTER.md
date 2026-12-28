# Defect Register (Final Certification)

No new Critical, High, or Medium defects were discovered during certification of `sakhibiz-final-master.zip`.

All prior defects remain resolved (`BUG-01â€“BUG-05`, Phase 2 `responseJsonSchema`, Phase 3 `SEC-01/02`/`OBS-01`/fail-closed snapshots/trusted IP, Phase 4.1 `gemini-3.5-flash` recovery, Phase 5 demo guard & keyboard focus, Phase 6 `P6-01` reversals/`P6-02` `verify.sql`/`P6-03` hosted suite).

Open pilot/production items:
- `P6-04` (Low): Duplicate customer with empty note hard to distinguish.
- `P6-05` (Medium, pilot): No retention limit / in-app deletion for `turns.input_text`.
- `P6-06` (Medium, pilot): Single shared `DEMO_EMAIL`, no sign-up / sign-out button.
- `P6-07` (Info): Verify responding model version via `npm run test:live:phase6`.
- `OBS-02` (Low): In-memory per-instance rate limiter.
- `OBS-03` (Low): CSP `'unsafe-inline'`.
- `OBS-04` (Info): No separate `DEMO` badge on Reset demo button.
- `OBS-05` (Info): Millisecond TOCTOU window on `confirm_turn()` non-negative balance drift.
