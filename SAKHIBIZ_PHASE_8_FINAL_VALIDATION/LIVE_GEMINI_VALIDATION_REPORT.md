# SakhiBiz â€” Phase 8: Live Gemini Validation Report

**Model:** `gemini-3.5-flash` (`lib/gemini.ts`, `TIMEOUT_MS = 20_000`, 1 retry on `503`)
**Verdict:** **PARTIAL** *(3/3 HTTP 200 responses passed JSON/Zod/extraction; remaining failures were provider `503`/`TimeoutError`/`429`)*

---

## 1. `npm run test:live` (`tests/live/gemini.test.ts`)

- **Exit code:** `1`
- **Duration:** `51.79s`
- **Counts:** `3 passed`, `5 failed` (`unavailable` / `busy` only â€” **0 schema/extraction mismatches**)

| # | Prompt (invented) | Context | Result | Latency | HTTP / Error | Extracted Output (when 200) |
|---|---|---|---|---:|---|---|
| 1 | `Meena paid two hundred rupees for the blouse` | `nothing` | **PASS** | `5,572 ms` | `200` | `intent=payment, customer_name=Meena, customer_name_latin=Meena, order_item=blouse, amount_rupees=200, is_advance=false` |
| 2 | `à²®à³€à²¨à²¾ à²¬à³à²²à³Œà²¸à³â€Œà²—à³† à²‡à²¨à³à²¨à³‚à²°à³ à²°à³‚à²ªà²¾à²¯à²¿ à²•à³Šà²Ÿà³à²Ÿà²°à³` | `nothing` | **FAIL (provider)** | `24,045 ms` | `503` â†’ `TimeoutError` (`unavailable`) | â€” |
| 3 | `à¤«à¤¼à¤¾à¤¤à¤¿à¤®à¤¾ à¤¨à¥‡ lehenga à¤•à¥‡ à¤²à¤¿à¤ à¤¡à¥‡à¤¢à¤¼ à¤¹à¤œà¤¼à¤¾à¤° rupees à¤¦à¤¿à¤` | `nothing` | **PASS** | `14,069 ms` | `200` | `intent=payment, customer_name=à¤«à¤¼à¤¾à¤¤à¤¿à¤®à¤¾, customer_name_latin=Fatima, order_item=lehenga, amount_rupees=1500` |
| 4 | `à²®à³€à²¨à²¾ à²’à²‚à²¦à³ à²¸à²¾à²µà²¿à²° advance à²•à³Šà²Ÿà³à²Ÿà²°à³` | `nothing` | **FAIL (provider)** | `2,350 ms` | `503` â†’ `503` (`unavailable`) | â€” |
| 5 | `à¤®à¥€à¤¨à¤¾ à¤•à¤¾ à¤à¤¡à¤µà¤¾à¤‚à¤¸ à¤¬à¥à¤²à¤¾à¤‰à¤œà¤¼ à¤®à¥‡à¤‚ à¤²à¤—à¤¾ à¤¦à¥‹` | `nothing` | **FAIL (quota)** | `156 ms` | `429` (`busy`) | â€” |
| 6 | `No, the other Lakshmi` | `change` | **FAIL (quota)** | `108 ms` | `429` (`busy`) | â€” |
| 7 | `à²‡à²²à³à²², à²®à³à²¨à³à²¨à³‚à²°à³ à²®à²¾à²¡à²¿` | `change` | **PASS** | `4,650 ms` | `200` | `intent=answer, customer_name=null, order_item=null, amount_rupees=300` |
| 8 | `Meena will pay 500 tomorrow` | `nothing` | **FAIL (quota)** | `182 ms` | `429` (`busy`) | â€” |

## 2. `npm run test:live:phase6` (`tests/live/ten-sentences.test.ts`)

- **Exit code:** `1`
- **Duration:** `752 ms`
- **Requests sent:** `1` (immediately stopped on HTTP `429`, `238 ms` â€” remaining 9 prompts aborted safely without wasting quota).
- **Status:** **BLOCKED** by per-minute API rate limit immediately following `test:live`.

## 3. Observations

- **Schema & Zod safety:** 100% of HTTP 200 responses (`3/3`) produced strict valid JSON matching `extractionSchema` and the expected semantic values (including Hindi-English number word `à¤¡à¥‡à¤¢à¤¼ à¤¹à¤œà¤¼à¤¾à¤°` â†’ `1500` and Kannada correction `à²‡à²²à³à²², à²®à³à²¨à³à²¨à³‚à²°à³ à²®à²¾à²¡à²¿` â†’ `intent: "answer", amount_rupees: "300"`).
- **Failure handling:** `lib/gemini.ts` correctly mapped `503` to `unavailable`, `429` to `busy`, and logged **zero** API keys or user sentences.
- **No database writes:** Neither live suite touches Supabase.
- **Action needed:** Re-run `npm run test:live:phase6` independently after quota cool-down (and/or upgrade to a paid Gemini tier before pilot).
