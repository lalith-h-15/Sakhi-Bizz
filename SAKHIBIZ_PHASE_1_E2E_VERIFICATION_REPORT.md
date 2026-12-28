# SakhiBiz — Phase 1 Playwright E2E Verification Report

**Report Date:** 2026-12-27  
**Working Copy:** `C:\Users\lalit\.gemini\antigravity\scratch\sakhibiz-phase-1-hardened\sakhibiz` (branch `phase1-hardening`, commit `bcdbd2d`)  
**Browser Used:** Playwright bundled Chromium (`Chrome for Testing 161.0.8219.4`, v1260)  
**Temporary Verification Config:** `playwright.verify.config.ts` (original `playwright.config.ts` untouched)  
**Application Source Changes:** None  
**Test Assertion Changes:** None  

---

## 1. Installed Browser Inspection

| Browser | Path Checked | Installed |
|---|---|---|
| Microsoft Edge | `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` | **Yes** |
| Microsoft Edge (64-bit) | `C:\Program Files\Microsoft\Edge\Application\msedge.exe` | No |
| Google Chrome (64-bit) | `C:\Program Files\Google\Chrome\Application\chrome.exe` | No |
| Google Chrome (32-bit) | `C:\Program Files (x86)\Google\Chrome\Application\chrome.exe` | No |
| Google Chrome (User) | `C:\Users\lalit\AppData\Local\Google\Chrome\Application\chrome.exe` | No |
| Mozilla Firefox | `C:\Program Files\Mozilla Firefox\firefox.exe` | No |

### Playwright Bundled Chromium Installation
- **Command:** `npx playwright install chromium`
- **Exit code:** `0` (no Administrator privileges required)
- **Installed to:** `C:\Users\lalit\AppData\Local\ms-playwright\chromium-1260`
- **Version:** `Chrome for Testing 161.0.8219.4` (+ `ffmpeg-1013`, `chromium_headless_shell-1260`, `winldd-1007`)

---

## 2. E2E Configuration Comparison

- **Original `playwright.config.ts`:** Preserved untouched (`channel: "chrome"`).
- **Temporary `playwright.verify.config.ts`:** Identical in every option (`viewport: 360x640`, `hasTouch: true`, `isMobile: true`, `permissions: ["microphone"]`, fake mic launch flags, `fake-services.mjs` on port `4010`, `npm run build && npx next start -p 3100`, `SAKHIBIZ_E2E_MODE: "1"`), omitting only `channel: "chrome"` so Playwright launches its bundled Chromium.

---

## 3. E2E Execution Summary

- **Exact command:** `npx playwright test -c playwright.verify.config.ts`
- **Exit code:** `0`
- **Duration:** `1m 18s` (`1.3m`)
- **Passed:** `19`
- **Failed:** `0`
- **Skipped:** `0`

### Per-Test Results

| # | Test File & Line | Test Name | Duration | Result |
|---|---|---|---|---|
| 1 | `tests/e2e/audio.spec.ts:19` | refuses a wrong password and an unsigned request | 2.2s | **PASS** |
| 2 | `tests/e2e/audio.spec.ts:34` | records and transcribes in all three languages | 8.7s | **PASS** |
| 3 | `tests/e2e/audio.spec.ts:54` | a very fast double tap never sends a recording | 1.0s | **PASS** |
| 4 | `tests/e2e/audio.spec.ts:63` | stops by itself before 30 seconds | 31.0s | **PASS** |
| 5 | `tests/e2e/audio.spec.ts:76` | says nothing was saved and offers typing when speech fails | 2.9s | **PASS** |
| 6 | `tests/e2e/audio.spec.ts:89` | explains a blocked mic | 692ms | **PASS** |
| 7 | `tests/e2e/reliability.spec.ts:41` | a permission prompt left open can be cancelled, and a late yes does not record | 2.2s | **PASS** |
| 8 | `tests/e2e/reliability.spec.ts:55` | two taps in the same instant open the mic once, and it is released | 2.6s | **PASS** |
| 9 | `tests/e2e/reliability.spec.ts:70` | a recorder that will not start does not cut the next recording short | 867ms | **PASS** |
| 10 | `tests/e2e/reliability.spec.ts:91` | a recorder that never finishes does not leave the screen stuck | 4.1s | **PASS** |
| 11 | `tests/e2e/reliability.spec.ts:104` | a result is on screen without scrolling | 2.5s | **PASS** |
| 12 | `tests/e2e/reliability.spec.ts:112` | says that nothing is saved, before and after typing | 750ms | **PASS** |
| 13 | `tests/e2e/reliability.spec.ts:125` | the session cookie is hidden from scripts, and no key reaches the browser | 732ms | **PASS** |
| 14 | `tests/e2e/reliability.spec.ts:140` | a forged session is refused | 166ms | **PASS** |
| 15 | `tests/e2e/reliability.spec.ts:152` | the API refuses bad input without calling the speech service | 741ms | **PASS** |
| 16 | `tests/e2e/reliability.spec.ts:174` | Chrome finds no problem that would stop it installing the app | 691ms | **PASS** |
| 17 | `tests/e2e/reliability.spec.ts:182` | fails before recording when no supported audio MIME type exists and releases the mic *(BUG-01)* | 810ms | **PASS** |
| 18 | `tests/e2e/reliability.spec.ts:194` | rejects an oversized recording before uploading and releases the mic *(BUG-02)* | 1.6s | **PASS** |
| 19 | `tests/e2e/reliability.spec.ts:214` | recovers immediately if recorder.stop throws synchronously and releases the mic *(BUG-03)* | 858ms | **PASS** |

---

## 4. Expected Server Logs During Negative Tests

- `[WebServer] Demo sign-in failed { code: 'email_not_confirmed', status: 400 }` (expected during test #1; confirms unconfirmed demo user is distinguished from wrong password without leaking credentials)
- `[WebServer] Sarvam speech-to-text failed { status: 503, code: 'none' }` (expected during test #5; confirms API failure is logged with status/code only, never audio, transcript, or API key)

---

## 5. Updated Phase 1 Status

- **Automated Testing:** **PASS (AUTOMATED TEST VERIFIED)**
  - `npm ci`: **PASS** (exit `0`)
  - `npm run typecheck`: **PASS** (exit `0`)
  - `npm run lint`: **PASS** (exit `0`, 0 warnings / 0 errors)
  - `npm test`: **PASS** (exit `0`, 24/24 unit tests)
  - `npm run build`: **PASS** (exit `0`)
  - Playwright E2E (`playwright.verify.config.ts` with bundled Chromium): **PASS** (exit `0`, 19/19 tests)
  - All 5 reported bugs (`BUG-01` through `BUG-05`) are now verified by passing automated tests.
- **Note on Original `playwright.config.ts`:** Still targets `channel: "chrome"`, which requires Google Chrome to be installed if run directly.
- **Remaining Manual / Real-World Checks (`NOT TESTED`):**
  - Live Sarvam `saaras:v4` `codemix` API transcription with real credentials.
  - Physical Android phone recording & failure-path verification (`kn-IN`, `hi-IN`, `en-IN`).
  - Native Kannada and Hindi speaker review of `lib/strings.ts`.

No application source files were modified, nothing was deployed, and nothing was merged.
