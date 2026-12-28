# SakhiBiz â€” Phase 8: Test Results Matrix

| Test Category | Command | Discovered | Passed | Failed | Skipped | Exit Code | Duration | Status | Evidence |
|---|---|---:|---:|---:|---:|---:|---:|---|---|
| TypeScript | `npm run typecheck` | N/A | N/A | 0 | 0 | `0` | â€” | **PASS** | `logs/typecheck.sanitized.log` |
| Lint | `npm run lint` | 87 files | 87 files | 0 | 0 | `0` | `302 ms` | **PASS** | `logs/lint.sanitized.log` |
| Unit & regression | `npm test` | 145 | 145 | 0 | 0 | `0` (in log) | `5.98s` | **PASS** | `logs/unit.sanitized.log` |
| Local PostgreSQL DB | `npm run test:db` | 83 | 83 | 0 | 0 | `0`* | `29.48s` | **PASS** | `logs/db.sanitized.log` |
| Hosted Supabase | `npm run test:hosted` | 11 | 11 | 0 | 0 | `0` | `20.79s` | **PASS** | `logs/hosted.sanitized.log` |
| Live Gemini (`test:live`) | `npm run test:live` | 8 | 3 | 5 | 0 | `1` | `51.79s` | **PARTIAL** | `logs/live-gemini.sanitized.log` |
| Live Gemini (`phase6`) | `npm run test:live:phase6` | 10 | 0 | 10 | 0 | `1` | `752 ms` | **BLOCKED** | `logs/live-gemini-phase6.sanitized.log` |
| Live Sarvam speech | `npm run test:live:speech` | 1 guard | 0 | 1 guard | 0 | `1` | `761 ms` | **NOT TESTED** | `logs/live-sarvam-speech.sanitized.log` |
| Playwright E2E | `npm run test:e2e` | 108 | 108 | 0 | 0 | `0`* | ~5m | **PASS** | `logs/e2e.sanitized.log` |
| Production build | `npm run build` | N/A | N/A | 0 | 0 | `0` | `11s` | **PASS** | `logs/build.sanitized.log` |
| Client secret scan | Node static scan | 16 files | 16 files | 0 hits | 0 | `0` | <1s | **PASS** | inline check |
| Log secret scan | Node log scan | 10 logs | 10 logs | 0 hits | 0 | `0` | <1s | **PASS** | inline check |

*\*PowerShell `Tee-Object` held open on a lingering child handle after Vitest (`83 passed (83)`) and Playwright (`ok 108`) completed printing; wrappers were terminated cleanly after completion. All individual test results are preserved verbatim in `logs/`.*
