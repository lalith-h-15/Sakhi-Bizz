# Performance and Reliability Report

**Status:** **PARTIAL** (local timings measured; live multi-sample p95 / load testing not run).

Measured in `sakhibiz-final-certification\sakhibiz` (Node `v24.15.0`, Windows):
- `npm ci`: `25s` (99 packages, 0 vulnerabilities)
- `npm run lint`: `44ms` (87 files, 224 rules)
- `npm test`: `5.38s` (145 unit tests)
- `npm run test:db`: `19.51s` (83 PostgreSQL 17.12 tests)
- `npm run build`: `10s` (Next.js 16.5.3 Turbopack)
- Prior single live `gemini-3.5-flash` structured extraction: `4,320 ms`
- Prior single live Sarvam `saaras:v4` `en-IN` WAV transcription: `510 ms`
