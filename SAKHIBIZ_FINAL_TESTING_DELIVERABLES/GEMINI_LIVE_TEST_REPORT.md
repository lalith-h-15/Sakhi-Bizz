# Gemini Live Test Report

**Status:** **PARTIAL** (1 live English extraction verified in prior Phase 4.1; multilingual live suites **BLOCKED** â€” not re-run in this certification pass to preserve quota and isolation).

- Configured model: `gemini-3.5-flash` (`lib/gemini.ts:6`).
- Automated unit verification: `tests/unit/gemini.test.ts` (**21/21 passed**) + `tests/unit/ten-sentences.test.ts` (**11/11 passed**).
- Prior live evidence (Phase 4.1):
  - Minimal `"Reply with OK"` â†’ HTTP `200`, `finishReason: "STOP"`, `9,398 ms`.
  - Structured `extractPayment()` on `"Lakshmi paid me 500 rupees today for her blouse stitching."` â†’ HTTP `200`, `finishReason: "STOP"`, `validJson: true`, `zodAccepted: true`, `4,320 ms`, 0 DB writes.
- Remaining live checks: `npm run test:live` (8 multilingual prompts) and `npm run test:live:phase6` (10 sentences; reports responding model version).
