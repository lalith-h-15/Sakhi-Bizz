# SakhiBiz Passport — Critical Text Submission & Save Diagnostic Report

**Date:** 2026-12-29  
**Branch:** `fix/text-submission-diagnostics` (branched from `main` @ `e4ea1e28f0612ff2fae902707b96b6e3740d2c80`)  
**Production health observed live:** `GET https://sakhi-bizz.onrender.com/api/health?full=1` → HTTP `200`, `{"ok":true,"version":"e4ea1e2","database":"ready","signedPassports":false}`

---

## 1. Exact Convergence Point (Voice & Manual Text)

- **Voice path:** `components/talk.tsx` (`useRecorder` → `readClip()` → `sendRecording()` → `/api/transcribe` [Sarvam, **unchanged & working**] → `understand(reply.transcript, "voice")`).
- **Manual path:** `components/talk.tsx` (`submitTyped()` via **"Use this text"** → `understand(text, "typed")`).
- **Shared endpoint:** `lib/turn-client.ts` (`sendTurn()`) → **`POST /api/turns`** (`app/api/turns/route.ts`).

## 2. Root-Cause Diagnosis (Proven From Real Production `public.turns`)

Production `public.turns` (which uses column `reason`, not `error_code`) shows **all 5 latest failed submissions** recorded `reason = 'ai_setup'`:

| `input_kind` | `kind` | `reason` | Timestamp (UTC) |
|---|---|---|---|
| `typed` | `payment` | **`ai_setup`** | `13:33:29` |
| `typed` | `payment` | **`ai_setup`** | `13:32:21` |
| `voice` | `payment` | **`ai_setup`** | `13:31:51` |
| `voice` | `payment` | **`ai_setup`** | `13:30:22` |
| `voice` | `payment` | **`ai_setup`** | `13:29:38` |

### What this proves mathematically
1. **`GEMINI_API_KEY` IS set (non-empty)** — if it were missing, `env("GEMINI_API_KEY")` would have thrown *before* `recordTurn(..., "failed", "ai_setup")` (`app/api/turns/route.ts:138`).
2. **Auth, request validation, and Supabase reads/writes ALL succeeded.**
3. **`understand()` (`lib/gemini.ts`) returned `{ ok: false, error: "setup" }`**, which happens **only** when:
   - `GEMINI_BASE_URL` override was rejected by `resolveBaseUrl()`, **or**
   - Gemini API returned HTTP **`400`** (e.g. `API_KEY_INVALID` / bad request), **`401`** (invalid key), **`403`** (API disabled / billing / key restriction), or **`404`** (model unavailable on this key).

### Exact remaining external check (Render Logs — no access from this environment)
Look at the **`Gemini failed`** line in Render → `sakhi-bizz` → **Logs** (after deploying this branch, it now includes Google's safe enum `code` and `reason` + ISO `at`, never `error.message` or user text):
- `status: 400`, `reason: API_KEY_INVALID` or `status: 401` → replace `GEMINI_API_KEY` in Render Environment with a valid AI Studio key.
- `status: 403` → enable the Generative Language API / check billing or key restrictions.
- `status: 404` → model `gemini-3.5-flash` / `gemini-3.5-flash-lite` unavailable on this key.
- `status: 400` without `API_KEY_INVALID` → unsupported parameter/schema on your key's tier (paste only the `code` / `reason` / `model` / `status` from Render Logs).

## 3. Code Fix Implemented (Minimal & Strictly Scoped)

- **`lib/turn-types.ts`**: Added `"save_failed"` to `TurnError`.
- **`lib/turn-client.ts`**: Added `"save_failed"` to `TURN_ERRORS`.
- **`lib/strings.ts`**: Added safe user-facing `save_failed` message in **English, Hindi, and Kannada**.
- **`app/api/turns/route.ts`**:
  - Explicitly catches missing `GEMINI_API_KEY` with safe server log `"Turn route missing GEMINI_API_KEY"` → `500 { error: "setup" }`.
  - Distinguishes Supabase read/refresh/write errors (`500 { error: "save_failed" }`) from configuration (`setup`), auth (`signed_out` `401`), and extraction (`ai_failed` / `ai_busy` `502`).
  - Wraps `recordTurn(..., "failed", ...)` in `.catch` so logging a failure never hides the real AI error.
  - Never exposes DB errors, keys, stack traces, or user text.
- **Voice transcription / Sarvam (`app/api/transcribe`, `lib/sarvam.ts`, `components/use-recorder.ts`)**: **100% unchanged.**

## 4. Regression Tests Added

- [tests/unit/text-submission-pipeline.test.ts](tests/unit/text-submission-pipeline.test.ts) (**7 tests**):
  - Valid `typed` and `voice` text route through the same extraction endpoint to review without saving.
  - Explicit confirmation persists only with matching balance snapshot.
  - Missing `GEMINI_API_KEY` returns `500 { error: "setup" }` with no partial save.
  - `signed_out` (`401`) is distinguished from `setup`.
  - Supabase read & write failures return `500 { error: "save_failed" }`, distinct from `setup` and `ai_failed`.
  - Gemini `setup` (`ai_setup`) vs `unavailable` (`ai_failed`) return `502` safely with no duplicates or leaked internals.

## 5. Automated Verification Results

| Check | Result | Status |
|---|---|---|
| `npm run typecheck` | Exit `0` | **PASS** |
| `npm run lint` | `0` warnings, `0` errors (`230` files) | **PASS** |
| `npm test` | `25/25` files, **`1,186/1,186`** passed (`18.03s`, includes `7` new tests in `text-submission-pipeline.test.ts`) | **PASS** |
| `npm run build` | `Next.js 16.5.3` Turbopack, `56` routes, exit `0` | **PASS** |
| DB tests | No SQL/DB files changed (prior run: `153/153 PASS`) | **NOT RE-RUN** |

## 6. Deployment & Remaining Blockers

1. **Check live cause** via the 1-line SQL query above + **Render Logs** for `Gemini failed` / `Turn route missing GEMINI_API_KEY`.
2. **Add `PASSPORT_SIGNING_KEY` in Render** so `/api/health?full=1` flips `"signedPassports":true`.
3. **Approve & merge** `fix/text-submission-diagnostics` → `main` (not merged or deployed yet).
4. **Re-test** on your POCO X6 Pro after fixing the Render `GEMINI_API_KEY`/model status confirmed by step 1.
