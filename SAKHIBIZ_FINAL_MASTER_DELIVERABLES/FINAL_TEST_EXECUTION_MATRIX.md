# Final Test Execution Matrix

**Execution Date:** 2026-12-28 | **Environment:** Node `v24.15.0`, npm `11.12.1`, Windows, embedded `PostgreSQL 17.12`, Playwright bundled Chromium

| Test category | Result | Test count | Evidence | Remaining issue |
|---|---|---:|---|---|
| Clean installation (`npm ci`) | **PASS** | 99 pkgs | Exit `0`, 0 vulnerabilities (`23s`) | None |
| TypeScript (`npm run typecheck`) | **PASS** | â€” | Exit `0`, `tsc --noEmit` | None |
| Lint (`npm run lint`) | **PASS** | 87 files | Exit `0`, 0 warnings / 0 errors (`53ms`) | None |
| Unit tests (`npm test`) | **PASS** | **145/145** | Exit `0`, 12 test files (`4.40s`) | Mocked external APIs |
| Database tests (`npm run test:db`) | **PASS** | **83/83** | Exit `0`, 4 test files (`PostgreSQL 17.12`, `17.85s`) | Embedded DB, not hosted Supabase |
| Migration upgrade | **PASS** | Phases 2â†’3â†’5â†’6 | Verified in `conversations.test.ts` & `reversals.test.ts` | Hosted Supabase pending |
| E2E tests (`npm run test:e2e`) | **PASS** | **108/108** | Exit `0`, 10 spec files (`4.6m`) | Mocked Auth/Sarvam/Gemini |
| Production build (`npm run build`) | **PASS** | â€” | Exit `0`, Next.js `16.5.3` Turbopack (`12s`) | None |
| Gemini live | **PARTIAL** | 1 English extraction | Phase 4.1: `gemini-3.5-flash` HTTP `200`, `4,320 ms`, Zod PASS | 8- & 10-sentence multilingual suites (`test:live`, `test:live:phase6`) **BLOCKED** |
| Sarvam live | **PARTIAL** | 1 English WAV | Phase 5.1: `saaras:v4` `codemix` HTTP `200`, `510 ms` | Human `kn`/`hi`/codemix recordings **NOT TESTED** |
| Hosted Supabase (`npm run test:hosted`) | **BLOCKED** | 11 tests defined | Not executed in master folder | Needs hosted dev project credentials |
| Full real-service integration | **BLOCKED** | â€” | Scenarios Aâ€“L3 passed with mocks + real PG 17.12 | Needs all 3 live services together |
| Security audit | **PASS** | Static + 6 E2E | 0 Critical, 0 High, 0 Medium; 0 unsafe pattern hits | See `SECURITY_AUDIT_REPORT.md` (Low/Info notes) |
| Android physical (POCO X6 Pro) | **NOT TESTED** | â€” | Desktop Chromium mobile emulation passed (`device.spec.ts` 15/15) | Needs real device over HTTPS |
| Multilingual human review | **NOT TESTED** | â€” | Automated language switching passed | Needs consenting human recordings & native `kn`/`hi` copy review |
| Financial integrity | **PASS** | 83 DB + E2E | Integer paise, locks, idempotency, triggers, reversals | None in automated tests |
| Performance | **PARTIAL** | Local timings | Local build/test + single live AI/STT timings recorded | No multi-sample p95 / load testing |
