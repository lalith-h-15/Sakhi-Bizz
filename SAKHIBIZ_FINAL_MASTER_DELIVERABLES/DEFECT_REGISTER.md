# Defect Register (Consolidated Master)

No Critical defects remain open. **P6-01** (missing post-confirm reversal) was the sole High-severity pilot defect and is **FIXED** in Phase 6 / Master.

| ID | Severity | Description | Status |
|---|---|---|---|
| BUG-01â€“BUG-05 (Phase 1) | Medium/Low | Unsupported MIME, client 3 MiB check, sync `stop()` throw, chunked upload limit, `SARVAM_BASE_URL` guard | **FIXED** (Phases 1â€“6) |
| Phase 2 Gemini schema | High | `responseFormat` â†’ `responseMimeType` + `responseJsonSchema` | **FIXED** (Phases 2â€“6) |
| Phase 3 SEC-01/02, OBS-01 | Low | Safe `error.name` logging, CSP, rate limiting, fail-closed `expected` snapshots, trusted Vercel IP, IP counter clear on login | **FIXED** (Phases 3â€“6) |
| Phase 4.1 Model blocker | High | `gemini-3.8-flash` / `3.7-flash` timing out / `503` â†’ switched to verified `gemini-3.5-flash` | **FIXED** (Phases 4.1â€“6) |
| Phase 5 Demo reset guard | High | `reset_demo()` restricted to `private.demo_users` | **FIXED** (Phases 5â€“6) |
| Phase 5 Mic keyboard focus | Medium | `.mic` switched from `disabled` to `aria-disabled` | **FIXED** (Phases 5â€“6) |
| P6-01 | High (pilot) | No undo/reversal for confirmed mistakes â†’ added non-destructive `reverse_turn()` & UI | **FIXED** (Phase 6 / Master) |
| P6-02 (OBS-01) | Low | `verify.sql` omitted 5 private helpers â†’ updated to check all 25 functions (17/17 checks) | **FIXED** (Phase 6 / Master) |
| P6-03 | Low | Hosted test suite coverage gaps â†’ 3 tests added (11 total) | **FIXED** (Phase 6 / Master) |
| P6-04 | Low | Duplicate customer with empty note hard to distinguish | **OPEN** (future customer screen) |
| P6-05 | Medium (pilot) | No retention limit or in-app deletion for `turns.input_text` | **OPEN** (policy decision needed) |
| P6-06 | Medium (pilot) | Single shared `DEMO_EMAIL`, no sign-up / sign-out button | **OPEN** (needed before multi-user pilot) |
| P6-07 | Info | Google routing note (`gemini-3.5-flash` â†’ `3.6-flash` on Google side) | **OPEN** (run `npm run test:live:phase6`) |
| OBS-02 | Low | Per-instance in-memory rate limiter | **OPEN** (accepted for demo) |
| OBS-03 | Low | CSP permits `'unsafe-inline'` for Next.js bootstrap | **OPEN** (accepted for demo) |
| OBS-04 | Info | Reset demo button lacks separate `DEMO` badge | **OPEN** (DB guard active) |
| OBS-05 | Info | Tiny TOCTOU window on `confirm_turn()` non-negative balance drift | **OPEN** (cannot corrupt money) |
