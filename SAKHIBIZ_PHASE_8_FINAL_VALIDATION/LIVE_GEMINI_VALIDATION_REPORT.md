# SakhiBiz — Phase 8: Live Gemini Validation Report

**Model:** `gemini-3.5-flash` (`lib/gemini.ts`, `TIMEOUT_MS = 20_000`, 1 retry on `503`)  
**Verdict:** **PARTIAL** *(3/3 HTTP 200 responses passed JSON/Zod/extraction; remaining failures were provider `503`/`TimeoutError`/`429`)*

---

## 1. `npm run test:live` (`tests/live/gemini.test.ts`)

- **Exit code:** `1`
- **Duration:** `51.79s`
- **Counts:** `3 passed`, `5 failed` (`unavailable` / `busy` only — **0 schema/extraction mismatches**)

| # | Prompt (invented) | Context | Result | Latency | HTTP / Error | Extracted Output (when 200) |
|---|---|---|---|---:|---|---|
| 1 | `Meena paid two hundred rupees for the blouse` | `nothing` | **PASS** | `5,572 ms` | `200` | `intent=payment, customer_name=Meena, customer_name_latin=Meena, order_item=blouse, amount_rupees=200, is_advance=false` |
| 2 | `ಮೀನಾ ಬ್ಲೌಸ್‌ಗೆ ಇನ್ನೂರು ರೂಪಾಯಿ ಕೊಟ್ಟರು` | `nothing` | **FAIL (provider)** | `24,045 ms` | `503` → `TimeoutError` (`unavailable`) | — |
| 3 | `फ़ातिमा ने lehenga के लिए डेढ़ हज़ार rupees दिए` | `nothing` | **PASS** | `14,069 ms` | `200` | `intent=payment, customer_name=फ़ातिमा, customer_name_latin=Fatima, order_item=lehenga, amount_rupees=1500` |
| 4 | `ಮೀನಾ ಒಂದು ಸಾವಿರ advance ಕೊಟ್ಟರು` | `nothing` | **FAIL (provider)** | `2,350 ms` | `503` → `503` (`unavailable`) | — |
| 5 | `मीना का एडवांस ब्लाउज़ में लगा दो` | `nothing` | **FAIL (quota)** | `156 ms` | `429` (`busy`) | — |
| 6 | `No, the other Lakshmi` | `change` | **FAIL (quota)** | `108 ms` | `429` (`busy`) | — |
| 7 | `ಇಲ್ಲ, ಮುನ್ನೂರು ಮಾಡಿ` | `change` | **PASS** | `4,650 ms` | `200` | `intent=answer, customer_name=null, order_item=null, amount_rupees=300` |
| 8 | `Meena will pay 500 tomorrow` | `nothing` | **FAIL (quota)** | `182 ms` | `429` (`busy`) | — |

## 2. `npm run test:live:phase6` (`tests/live/ten-sentences.test.ts`)

- **Exit code:** `1`
- **Duration:** `752 ms`
- **Requests sent:** `1` (immediately stopped on HTTP `429`, `238 ms` — remaining 9 prompts aborted safely without wasting quota).
- **Status:** **BLOCKED** by per-minute API rate limit immediately following `test:live`.

## 3. Observations

- **Schema & Zod safety:** 100% of HTTP 200 responses (`3/3`) produced strict valid JSON matching `extractionSchema` and the expected semantic values (including Hindi-English number word `डेढ़ हज़ार` → `1500` and Kannada correction `ಇಲ್ಲ, ಮುನ್ನೂರು ಮಾಡಿ` → `intent: "answer", amount_rupees: "300"`).
- **Failure handling:** `lib/gemini.ts` correctly mapped `503` to `unavailable`, `429` to `busy`, and logged **zero** API keys or user sentences.
- **No database writes:** Neither live suite touches Supabase.
- **Action needed:** Re-run `npm run test:live:phase6` independently after quota cool-down (and/or upgrade to a paid Gemini tier before pilot).
