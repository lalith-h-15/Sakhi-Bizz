# SakhiBiz â€” Phase 8: Regression and E2E Report

## 1. Unit & Regression Tests (`npm test`)

- **Result:** **PASS** â€” `12 passed (12)` files, **`145 passed (145)`** tests in `5.98s`
- **Log:** `logs/unit.sanitized.log`
- **Notable suites verified in log:**
  - `tests/unit/sarvam.test.ts` (18 tests, 170ms)
  - `tests/unit/reversal-route.test.ts` (15 tests, 166ms)
  - `tests/unit/turns-route.test.ts` (12 tests, 223ms)
  - `tests/unit/defects-regression.test.ts` (9 tests, 211ms)
  - `tests/unit/security-hardening.test.ts` (8 tests, 369ms)
  - `tests/unit/gemini.test.ts` (21 tests, 2684ms)

## 2. Local Database Tests (`npm run test:db`)

- **Result:** **PASS** â€” `4 passed (4)` files, **`83 passed (83)`** tests in `29.48s` on embedded `PostgreSQL 17.12`
- **Log:** `logs/db.sanitized.log`
- **Key checks confirmed:** Phase 2â†’3 and reversal migrations preserve records and money totals, 10Ã— concurrent reversal executes once, confirmation/advance/reset concurrency never deadlocks, demo reset guard enforced (`2/2` tests).

## 3. Playwright End-to-End Tests (`npm run test:e2e`)

- **Result:** **PASS** â€” **`108/108`** tests logged `ok` (0 failures, 0 transient crashes in this run)
- **Log:** `logs/e2e.sanitized.log`
- **Note:** After test `108` (`tests\e2e\security.spec.ts:101:1`) printed `ok`, the PowerShell `Tee-Object` wrapper waited on a lingering webServer handle and was cancelled cleanly. No test failed.
- **Scope note:** All E2E tests use mocked Sarvam/Gemini services and do not represent live provider verification.
