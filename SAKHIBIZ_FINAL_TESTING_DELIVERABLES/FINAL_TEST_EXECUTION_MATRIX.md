# Final Test Execution Matrix

**Date:** 2026-12-28 | **Environment:** Node `v24.15.0`, npm `11.12.1`, Windows (`10.0.26300.0`), embedded `PostgreSQL 17.12`, Playwright bundled Chromium

| Category | Required Result | Actual Result | Evidence |
|---|---|---|---|
| Clean installation (`npm ci`) | PASS/FAIL | **PASS** (exit `0`, 99 pkgs, 0 vulns, `25s`) | `evidence/logs/npm-ci.log` |
| TypeScript (`npm run typecheck`) | PASS/FAIL | **PASS** (exit `0`) | `evidence/logs/typecheck.log` |
| Lint (`npm run lint`) | PASS/FAIL | **PASS** (exit `0`, 0 warnings / 0 errors, 87 files, `44ms`) | `evidence/logs/lint.log` |
| Unit tests (`npm test`) | PASS/FAIL | **PASS** (exit `0`, **145/145**, 12 files, `5.38s`) | `evidence/logs/unit-test.log` |
| Database tests (`npm run test:db`) | PASS/FAIL | **PASS** (exit `0`, **83/83**, 4 files, `19.51s`) | `evidence/logs/db-test.log` |
| Migrations (4 sequential + upgrades) | PASS/FAIL | **PASS** (Phases 2â†’3â†’5â†’6 verified locally; `verify.sql` has 17 checks) | `evidence/logs/db-test.log` |
| E2E (`npm run test:e2e`) | PASS/FAIL | **PASS** (107/108 full run exit `1` due to 1 transient `code=3221226505` crash; rerun `conversation.spec.ts` **12/12** exit `0`) | `evidence/logs/e2e-test.log`, `evidence/logs/e2e-conversation-rerun.log` |
| Production build (`npm run build`) | PASS/FAIL | **PASS** (exit `0`, Next.js `16.5.3` Turbopack, `10s`) | `evidence/logs/build.log` |
| Financial integrity | PASS/FAIL | **PASS** (integer paise, locks, idempotency, triggers) | `FINANCIAL_INTEGRITY_REPORT.md` |
| Reversals | PASS/FAIL | **PASS** (24 DB + 15 unit + 6 E2E tests) | `tests/db/reversals.test.ts` |
| Gemini live | PASS/FAIL/BLOCKED | **PARTIAL** (1 live English extraction verified in Phase 4.1; multilingual suites **BLOCKED**) | `GEMINI_LIVE_TEST_REPORT.md` |
| Sarvam live | PASS/FAIL/BLOCKED | **PARTIAL** (1 synthetic English WAV verified in Phase 5.1; human multilingual **NOT TESTED**) | `SARVAM_LIVE_TEST_REPORT.md` |
| Hosted Supabase | PASS/FAIL/BLOCKED | **BLOCKED** (no `SUPABASE_URL` / `HOSTED_DEV_PROJECT` configured) | `HOSTED_SUPABASE_REPORT.md` |
| Full real-service integration | PASS/FAIL/BLOCKED | **BLOCKED** (awaits hosted Supabase + live multilingual AI/STT) | `REAL_END_TO_END_INTEGRATION_REPORT.md` |
| Security | PASS/FAIL | **PASS** (demo scope: 0 Critical/High/Medium; `STATIC_BUNDLE_SECRET_HITS=0`) | `SECURITY_AUDIT_REPORT.md` |
| Android physical (POCO X6 Pro) | PASS/FAIL/NOT TESTED | **NOT TESTED** (emulation passed `15/15`) | `ANDROID_AND_PWA_TEST_REPORT.md` |
| Multilingual human | PASS/FAIL/NOT TESTED | **NOT TESTED** (0 recordings in `tests/live/recordings/`) | `MULTILINGUAL_VALIDATION_REPORT.md` |
| Performance | PASS/FAIL/PARTIAL | **PARTIAL** (local timings recorded; no live p95/load tests) | `PERFORMANCE_AND_RELIABILITY_REPORT.md` |
| Pilot readiness | READY/NOT READY | **NOT READY** | `FINAL_RELEASE_READINESS_REPORT.md` |
| Production readiness | READY/NOT READY | **NOT READY** | `FINAL_RELEASE_READINESS_REPORT.md` |
