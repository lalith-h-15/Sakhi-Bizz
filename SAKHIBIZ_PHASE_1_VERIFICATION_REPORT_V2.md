# SakhiBiz â€” Phase 1 Hardening, Bug Fixes & Independent Re-Verification Report (V2)

**Report Date:** 2026-12-27
**Baseline Archive:** `sakhibiz-phase-1-reviewed.zip` (preserved untouched)
**Original QA Directory:** `C:\Users\lalit\.gemini\antigravity\scratch\sakhibiz-phase-1-qa\sakhibiz` (preserved untouched)
**Hardened Working Copy:** `C:\Users\lalit\.gemini\antigravity\scratch\sakhibiz-phase-1-hardened\sakhibiz` (Git branch `phase1-hardening`, baseline commit `c827eea`)
**Scope:** Controlled Phase 1 hardening and re-verification only. Zero Phase 2 features, zero dependency upgrades, zero UI redesign.

---

## Status Definitions

- **PASS** â€” executed successfully.
- **FAIL** â€” executed and failed.
- **BLOCKED** â€” could not execute because of an external limitation.
- **NOT TESTED** â€” not independently verified.

---

## 1. Overall Status

**Overall Status: `NOT FULLY VERIFIED` (All 5 reported bugs fixed; TypeScript, Lint, Unit Tests, Production Build, Static Security & Scope Checks `PASS`; Playwright E2E `BLOCKED` by Chrome install privileges; Live Sarvam API, Physical Android & Native Language Review `NOT TESTED`)**

Phase 1 cannot yet be labelled *AUTOMATED TEST VERIFIED* because Playwright E2E (`npm run test:e2e`) could not execute in this environment after `npx playwright install chrome` failed with insufficient Windows privileges. It also remains *NOT FULLY VERIFIED* until live Sarvam speech and physical Android tests are completed.

| Area | Status | Evidence |
|---|---|---|
| Dependency installation (`npm ci`) | **PASS** | Exit code `0`; 81 packages added, 0 vulnerabilities |
| TypeScript (`npm run typecheck`) | **PASS** | Exit code `0` |
| Lint (`npm run lint`) | **PASS** | Exit code `0`; 0 warnings, 0 errors (29 files, 224 rules) |
| Unit tests (`npm test`) | **PASS** | Exit code `0`; 3 files passed, 24/24 tests passed |
| Playwright E2E (`npm run test:e2e`) | **BLOCKED** | `npx playwright install chrome` exited `1` (insufficient privileges) |
| Production build (`npm run build`) | **PASS** | Exit code `0`; compiled cleanly |
| Static security review | **PASS** | No unresolved critical or high-severity issues; all 5 bugs fixed |
| Phase 1 scope integrity | **PASS** | Zero DB tables/writes, zero LLM/TTS, zero UPI, zero persistent memory |
| Live Sarvam integration | **NOT TESTED** | No live `SARVAM_API_KEY` or Supabase environment |
| Physical Android testing | **NOT TESTED** | No physical Android device available |
| Native language review (`kn` / `hi`) | **NOT TESTED** | `lib/strings.ts:25` still awaiting native speaker sign-off |

---

## 2. Environment Details

- **OS:** Windows (PowerShell 5.1)
- **Node.js:** `v24.15.0`
- **npm:** `11.12.1`
- **Git Baseline:** `master` commit `c827eea` (39 files from `sakhibiz-phase-1-reviewed.zip`)
- **Working Branch:** `phase1-hardening`
- **Browser:** Google Chrome not installed; `npx playwright install chrome` failed due to insufficient privileges.

---

## 3. Summary of Bug Fixes & Modified Files

| File | Change Reason |
|---|---|
| `components/use-recorder.ts` | **BUG-01:** Fail fast before starting `MediaRecorder` if no type in `RECORDING_TYPES` is supported (releases mic, resets to `idle`, calls `onError("mic_missing")`). **BUG-02:** Reject clips exceeding `MAX_BYTES` (3 MiB) or unsupported MIME type before upload (releases mic, resets to `idle`, calls `onError("bad_audio")`). **BUG-03:** Wrap `recorder.stop()` in `try/catch` to recover immediately via `finish("mic_missing")` if it throws synchronously. |
| `app/api/transcribe/route.ts` | **BUG-04:** Replace `Content-Length`-only check with streaming `readBoundedBody(request, MAX_REQUEST_BYTES)` so chunked requests without `Content-Length` are aborted and rejected with `413` as soon as cumulative bytes exceed `MAX_BYTES + 10_000`. Existing server-side `audio.size > MAX_BYTES` check remains intact. |
| `lib/sarvam.ts` | **BUG-05:** Add `resolveSarvamBaseUrl()` enforcing `https://api.sarvam.ai` in production. Rejects arbitrary external hosts in all environments, rejects loopback overrides in Vercel production even if `SAKHIBIZ_E2E_MODE=1`, rejects credentials/paths/queries/hashes, and logs only a static message without exposing URLs or keys. |
| `playwright.config.ts` | **BUG-05:** Add `SAKHIBIZ_E2E_MODE: "1"` to `webServer.env` so local E2E runs (`next start` against `http://localhost:4010`) continue to pass the validated loopback override guard. |
| `tests/unit/sarvam.test.ts` | Regression unit tests for `resolveSarvamBaseUrl()` and `transcribe()` rejecting arbitrary endpoint overrides without calling `fetch` or leaking URLs/keys. |
| `tests/unit/transcribe-route.test.ts` | New unit test file covering `POST /api/transcribe` unauthenticated (`401`), chunked upload without `Content-Length` exceeding limit (`413`), oversized `Content-Length` (`413`), and invalid language/MIME/empty/oversized `File` (`400`). |
| `tests/e2e/reliability.spec.ts` | Added 3 E2E regression tests (BUG-01 unsupported MIME, BUG-02 oversized clip before upload, BUG-03 synchronous `recorder.stop()` throw) without modifying any of the 16 existing E2E tests. |
| `README.md` | Documented `npx playwright install chrome` requirement and the Phase 1 safety limits (client size/MIME checks, streaming chunked limit + Vercel body-size note, production Sarvam endpoint pinning). |

### Verification Status of Each Fix

| Bug | Code Fix | Automated Test Coverage | Status |
|---|---|---|---|
| BUG-01 (Unsupported MIME) | Applied in `components/use-recorder.ts` | E2E regression test added in `tests/e2e/reliability.spec.ts` (execution **BLOCKED** by Chrome install) | Statically reviewed; E2E **BLOCKED** |
| BUG-02 (Client-side 3 MiB check) | Applied in `components/use-recorder.ts` | E2E regression test added in `tests/e2e/reliability.spec.ts` (execution **BLOCKED** by Chrome install) | Statically reviewed; E2E **BLOCKED** |
| BUG-03 (Sync `recorder.stop()` throw) | Applied in `components/use-recorder.ts` | E2E regression test added in `tests/e2e/reliability.spec.ts` (execution **BLOCKED** by Chrome install) | Statically reviewed; E2E **BLOCKED** |
| BUG-04 (Chunked upload size limit) | Applied in `app/api/transcribe/route.ts` | Unit-tested in `tests/unit/transcribe-route.test.ts` (**PASS**) | **PASS** (unit-verified) |
| BUG-05 (`SARVAM_BASE_URL` override) | Applied in `lib/sarvam.ts` + `playwright.config.ts` | Unit-tested in `tests/unit/sarvam.test.ts` (**PASS**) | **PASS** (unit-verified) |

---

## 4. Automated Verification Results

### 4.1 Dependency Installation
- **Status:** **PASS**
- **Command:** `npm ci`
- **Exit code:** `0`
- **Output:** `added 81 packages, and audited 82 packages in 27s`, `found 0 vulnerabilities`.

### 4.2 TypeScript Type Checking
- **Status:** **PASS**
- **Command:** `npm run typecheck` (`tsc --noEmit`)
- **Exit code:** `0`
- **Errors:** None.

### 4.3 Linting
- **Status:** **PASS**
- **Command:** `npm run lint` (`oxlint --deny-warnings`)
- **Exit code:** `0`
- **Output:** `Found 0 warnings and 0 errors. Finished in 32ms on 29 files with 224 rules using 20 threads.`

### 4.4 Unit Tests
- **Status:** **PASS**
- **Command:** `npm test` (`vitest run`)
- **Exit code:** `0`
- **Passed:** `24` (3 test files)
  - `tests/unit/audio.test.ts`: `2 passed`
  - `tests/unit/transcribe-route.test.ts`: `4 passed` (initial run failed due to `vi.mock` hoisting; fixed with `vi.hoisted()` and re-run cleanly)
  - `tests/unit/sarvam.test.ts`: `18 passed`
- **Failed:** `0`
- **Skipped:** `0`

### 4.5 Playwright End-to-End Tests
- **Status:** **BLOCKED**
- **Install command:** `npx playwright install chrome`
- **Exit code:** `1`
- **Exact error:**
  ```text
  Downloading Google Chrome
  Installing Google Chrome
  ERROR: Failed to install Google Chrome.
  ERROR: This could be due to insufficient privileges, in which case re-running as Administrator may help.
  Failed to install browsers
  Error: Failed to install chrome
  ```
- **Test count:** 19 tests present (16 original + 3 new regression tests in `tests/e2e/reliability.spec.ts`); **0 executed** because Google Chrome could not be installed without Administrator privileges.

### 4.6 Production Build
- **Status:** **PASS**
- **Command:** `npm run build` (`next build`)
- **Exit code:** `0`
- **Output:** Compiled cleanly in `2.5s`, TypeScript finished in `815ms`, static pages generated in `395ms`.
  - Routes: `Æ’ /`, `â—‹ /_not-found`, `Æ’ /api/transcribe`, `â—‹ /manifest.webmanifest`, `Æ’ /sign-in`, `Æ’ Proxy (Middleware)`.
- **Non-fatal warning:** `Next.js ignored package-lock.json in C:\Users\lalit because it is outside the current Git repository`.

---

## 5. Independent Code & Security Review

- **Memory leaks / mic tracks:** Every exit path in `use-recorder.ts` (`discarded`, unsupported MIME, `finish()`, `catch`, unmount effect) invokes `release()` to stop all `MediaStreamTrack`s.
- **Timers:** `ticker`, `limit`, and `overdue` are all cleared inside `finish()`, which is guarded by `if (finished) return;`.
- **Duplicate submissions / race conditions:** `phaseRef.current` prevents double-tap starts before React re-renders; `finished` prevents duplicate `onClip`/`onError` callbacks even if `recorder.stop()` throws synchronously.
- **Stale React state:** `handlers.current` ref stays synced with latest callbacks; language buttons are disabled while busy.
- **Authentication & secrets:** `currentUserId()` verifies JWTs via `supabase.auth.getClaims()`; `env.ts`, `sarvam.ts`, and `supabase/server.ts` import `"server-only"`; zero `NEXT_PUBLIC_` secrets exist.
- **Logging:** Static error strings and validated `error.code` only; API keys, override URLs, audio, and transcripts are never logged.
- **Platform limitation note (BUG-04):** On Vercel, the platform enforces its serverless request-body limit (~4.5 MB) before `/api/transcribe` runs. `readBoundedBody()` enforces `MAX_BYTES + 10_000` inside the route for both declared `Content-Length` and chunked transfer bodies.

---

## 6. Phase 1 Scope Integrity

A repository-wide search across `app/`, `components/`, and `lib/` for `NEXT_PUBLIC_`, `.from(`, `.rpc(`, `.storage`, `gemini`, `openai`, `speechSynthesis`, `indexedDB`, `sessionStorage`, and `upi` returned **0 matches**.

- Zero financial database writes or tables.
- Zero customer, order, or payment models.
- Zero Gemini or other LLM integrations.
- Zero text-to-speech.
- Zero persistent business memory (`localStorage` stores only `"sakhibiz-language"`).
- Zero automatic UPI integration.

---

## 7. Outstanding Manual Verification

### A. Run Playwright E2E (on a machine with Google Chrome or Administrator privileges)
1. Install Chrome or run `npx playwright install chrome` in an elevated shell.
2. Run `npm run test:e2e` and confirm all **19** tests pass (16 original + 3 regression tests).

### B. Live Sarvam & Physical Android Checklist
Use invented names only. Never speak real phone numbers, customer records, or bank details.

- [ ] Verify live Sarvam `saaras:v4` `codemix` transcription with `SARVAM_API_KEY` configured.
- [ ] **Kannada (`kn-IN`):** Read both sample prompts + one spontaneous sentence; check names, amounts, and tailoring terms.
- [ ] **Hindi (`hi-IN`):** Same as above.
- [ ] **English (`en-IN`):** Same as above.
- [ ] Verify English-Kannada and English-Hindi mixed speech.
- [ ] Play back recorded audio and confirm clarity.
- [ ] Speak past 30 seconds; confirm auto-stop before 30 s and transcript display.
- [ ] Confirm Android's green microphone indicator disappears immediately after stopping.
- [ ] Block mic permission in Chrome settings; confirm error message + typing fallback.
- [ ] Enable airplane mode and record; confirm *"Nothing was saved."* + typing fallback.
- [ ] Simulate API failure and confirm clean recovery.
- [ ] Install PWA to home screen, launch standalone, and record once.
- [ ] Background or lock phone during recording; confirm mic releases cleanly.
- [ ] Native Kannada and Hindi speaker review of `lib/strings.ts`.

---

## 8. Deliverables

1. Hardened source code: `C:\Users\lalit\.gemini\antigravity\scratch\sakhibiz-phase-1-hardened\sakhibiz`
2. Updated `README.md`
3. This report: `SAKHIBIZ_PHASE_1_VERIFICATION_REPORT_V2.md`
4. Clean ZIP archive (excluding `node_modules`, `.next`, `.git`, `test-results`, `playwright-report`): `C:\Users\lalit\.gemini\antigravity\scratch\sakhibiz-phase-1-hardened.zip`
