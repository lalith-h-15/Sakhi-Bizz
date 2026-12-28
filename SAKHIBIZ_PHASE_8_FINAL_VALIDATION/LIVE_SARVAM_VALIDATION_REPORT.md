# SakhiBiz — Phase 8: Live Sarvam Validation Report

**Model:** `saaras:v4` (`mode: "codemix"`, `TIMEOUT_MS = 20_000`, `lib/sarvam.ts`)  
**Verdict:** **NOT TESTED** *(no human recordings available in `tests/live/recordings/`)*

---

## 1. Recordings Directory Audit (`tests/live/recordings/`)

Only `README.md` (`2,549` bytes) is present. Zero audio recordings exist.

| Language / Scenario | Human Recording Present | Status |
|---|---|---|
| English (`en-IN`) | No | **NOT TESTED** |
| Kannada (`kn-IN`) | No | **NOT TESTED** |
| Hindi (`hi-IN`) | No | **NOT TESTED** |
| Kannada-English code-mix (`kn-mixed`) | No | **NOT TESTED** |
| Hindi-English code-mix (`hi-mixed`) | No | **NOT TESTED** |

## 2. Guard Execution (`npm run test:live:speech`)

- **Command:** `npm run test:live:speech`
- **Exit code:** `1` (`761 ms`)
- **Output:** `NOT TESTED: there are no recordings in tests/live/recordings. Nothing was sent.`
- **Requests sent to Sarvam:** `0`
- **Evidence:** `logs/live-sarvam-speech.sanitized.log`

## 3. Compliance

- No synthetic audio was generated or mislabeled as human speech.
- No personal or customer recordings were used.
- `SARVAM_API_KEY` is confirmed **PRESENT** in `.env.local` (value never printed).
- Unit tests (`tests/unit/sarvam.test.ts`: **18/18 PASS**) verify MIME handling, language codes, error mapping, malformed response rejection, empty-transcript handling, and safe logging.
- Prior Phase 5.1 historical single synthetic English WAV test (`HTTP 200`, `510 ms`) is **not** counted as human multilingual validation.
