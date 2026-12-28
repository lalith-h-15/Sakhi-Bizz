# SakhiBiz — Hosted Supabase Configuration Preflight Report

**Timestamp:** 2026-12-28T14:16+05:30  
**Project Directory:** `C:\Users\lalit\.gemini\antigravity\scratch\sakhibiz-final-certification\sakhibiz`  
**Branch:** `final-certification`  
**Overall Preflight Result:** **READY**

> No secret values, passwords, API keys, URLs, or project references are printed or stored in this report. `npm run test:hosted` was **NOT** executed during this preflight.

---

## 1. Environment Variable Presence (`.env.local`)

`.env.local` exists (439 bytes), UTF-8 without BOM (`HAS_UTF8_BOM=false`).

| Variable | Status |
|---|---|
| `SUPABASE_URL` | PRESENT |
| `SUPABASE_PUBLISHABLE_KEY` | PRESENT |
| `DEMO_EMAIL` | PRESENT |
| `HOSTED_DEV_PROJECT` | PRESENT |
| `HOSTED_DEMO_PASSWORD` | PRESENT |
| `HOSTED_OTHER_EMAIL` | PRESENT |
| `HOSTED_OTHER_PASSWORD` | PRESENT |

*(Optional provider keys in `.env.example`, not read by `npm run test:hosted`: `GEMINI_API_KEY` = PRESENT, `SARVAM_API_KEY` = PRESENT.)*

---

## 2. Configuration Validation

| Check | Result | Notes |
|---|---|---|
| URL format validation (`SUPABASE_URL`) | **PASS** | Valid HTTPS `*.supabase.co` URL, non-placeholder, no path/query/hash |
| Project reference match (`HOSTED_DEV_PROJECT`) | **PASS** | Exact match with the first hostname segment of `SUPABASE_URL` |
| Publishable key format check (`SUPABASE_PUBLISHABLE_KEY`) | **PASS** | Uses `sb_publishable_` prefix (not a secret or service-role key) |
| Demo email format (`DEMO_EMAIL`) | **PASS** | Valid email format |
| Other email format (`HOSTED_OTHER_EMAIL`) | **PASS** | Valid email format |
| Distinct test emails | **PASS** | `DEMO_EMAIL` and `HOSTED_OTHER_EMAIL` are different |
| Password variables non-empty | **PASS** | Both `HOSTED_DEMO_PASSWORD` and `HOSTED_OTHER_PASSWORD` are non-empty |
| Git ignore check (`.env.local`) | **PASS** | Matched by `.gitignore:5:.env*` |
| Secret non-exposure | **PASS** | Zero values printed or recorded |

---

## 3. Hosted Test Configuration Review

| File | Result | Notes |
|---|---|---|
| `package.json` | **PASS** | `"test:hosted": "vitest run --config vitest.hosted.config.mts"` |
| `vitest.hosted.config.mts` | **PASS** | Runs `tests/hosted/**/*.test.ts` with `fileParallelism: false`, `testTimeout: 30_000`, `hookTimeout: 60_000` |
| `tests/hosted/supabase.test.ts` | **PASS** | Reads the 7 required variables via `process.loadEnvFile(".env.local")`. Refuses to run unless `HOSTED_DEV_PROJECT` matches `SUPABASE_URL`. Calls `reset_demo()` exclusively on the allowlisted `demo` user; never resets `other` (and asserts `other` receives `42501`). |

---

## 4. Next Step

Preflight is **READY**. Awaiting explicit approval to run `npm run test:hosted` (11 tests against the hosted Supabase development project).
