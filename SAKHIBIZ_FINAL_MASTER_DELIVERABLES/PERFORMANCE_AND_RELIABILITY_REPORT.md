# Performance and Reliability Report

- **Measured local timings:**
  - `npm ci`: `23s` (99 packages, 0 vulnerabilities)
  - `npm run lint`: `53ms` (87 files, 224 rules)
  - `npm test`: `4.40s` (145 unit tests)
  - `npm run test:db`: `17.85s` (83 PostgreSQL 17.12 tests)
  - `npm run build`: `12s` (Next.js 16.5.3 Turbopack)
  - Prior live `gemini-3.5-flash` structured extraction: `4,320 ms` (well inside `20,000 ms` timeout)
  - Prior live Sarvam `saaras:v4` `en-IN` WAV transcription: `510 ms` (well inside `20,000 ms` timeout)
- **Reliability guards verified:** 29.5s auto-stop, 600ms min duration, 3 MiB client+server size limit (including chunked bodies), synchronous `recorder.stop()` recovery, 3s `onstop` overdue fallback, `visibilitychange` stop, unmount mic release, single HTTP `503` Gemini retry, no retry on `TimeoutError`.
- **Not measured:** Load testing, multi-sample live AI/STT p95 latency, cold-start latency on Vercel `bom1`.
