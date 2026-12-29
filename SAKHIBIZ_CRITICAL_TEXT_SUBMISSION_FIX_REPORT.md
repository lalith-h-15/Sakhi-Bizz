# SakhiBiz Passport — Critical Text Submission & Save Diagnostic Report

**Date:** 2026-12-29  
**Branch:** `fix/text-submission-diagnostics` (branched from `main` @ `e4ea1e28f0612ff2fae902707b96b6e3740d2c80`)  
**Production health observed live:** `GET https://sakhi-bizz.onrender.com/api/health?full=1` → HTTP `200`, `{"ok":true,"version":"e4ea1e2","database":"ready","signedPassports":false}`

---

## 1. Exact Convergence Point (Voice & Manual Text)

- **Voice path:** `components/talk.tsx` (`useRecorder` → `readClip()` → `sendRecording()` → `/api/transcribe` [Sarvam, **unchanged & working**] → `understand(reply.transcript, "voice")`).
- **Manual path:** `components/talk.tsx` (`submitTyped()` via **"Use this text"** → `understand(text, "typed")`).
- **Shared endpoint:** `lib/turn-client.ts` (`sendTurn()`) → **`POST /api/turns`** (`app/api/turns/route.ts`).

## 2. Root-Cause Diagnosis (Evidence-Based — Do NOT Guess Render Secrets)

Because Render logs and `GEMINI_API_KEY` are not accessible in this environment, **the live failure cannot be pinned to one specific secret/status without reading Render logs or the `turns` row**, but our code audit narrowed the error `"The app is not set up correctly. Nothing was saved."` (`{ error: "setup" }`) to **one of three exact lines in `POST /api/turns` (`app/api/turns/route.ts`)**:

1. **Gemini API HTTP `400`, `401`, `403`, or `404` (`lib/gemini.ts:187–188`)** — e.g., invalid/expired `GEMINI_API_KEY`, model unavailable on this key's tier (`gemini-3.5-flash` / `gemini-3.5-flash-lite`), or rejected `GEMINI_BASE_URL` override.
   - *Writes `error = 'ai_setup'` into `public.turns` and returns `502 { error: "setup" }`.*
2. **Missing `GEMINI_API_KEY` (`app/api/turns/route.ts:134`)** — `/api/health?full=1` does **not** test `GEMINI_API_KEY`!
   - *Previously fell into the generic `catch` block returning `500 { error: "setup" }` with no `public.turns` row written.*
3. **Any Supabase RPC / runtime exception in `POST /api/turns` (`app/api/turns/route.ts:152–155`)** — previously masked as `500 { error: "setup" }` even though it was a database/runtime failure, not a configuration issue!

### 1-Second Live Proof Query (run read-only in Supabase SQL Editor on `iixqtklfzvirwhasruws`)

```sql
select status, kind, error_code, created_at
from public.turns
where status = 'failed'
order by created_at desc
limit 5;
```

- If latest row shows **`ai_setup`** → check **Render Logs** for `Gemini failed { model, status }` (`401`/`403` = bad `GEMINI_API_KEY`; `404` = model unavailable on your key; `400` = request field/tier mismatch).
- If **no new row** was added when you clicked "Use this text" → check **Render Logs** for `Turn route missing GEMINI_API_KEY` or `Turn route failed`.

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
