# Sarvam Integration Report

- **Endpoint:** `POST https://api.sarvam.ai/speech-to-text`
- **Auth:** `api-subscription-key` header (server-only).
- **Model & Mode:** `saaras:v4`, `mode: "codemix"`, languages `kn-IN`, `hi-IN`, `en-IN`.
- **Timeout:** `20,000 ms` (`AbortSignal.timeout(20_000)`).
- **Upload Validation:** `/api/transcribe` accepts only `audio/webm`, `audio/mp4` (`m4a`), and `audio/ogg`; rejects `audio/wav`, empty files, and payloads > `3 MiB` (including chunked requests without `Content-Length`).
- **Unit Verification:** `tests/unit/sarvam.test.ts` (**18/18 passed**) + `tests/unit/transcribe-route.test.ts` (**6/6 passed**).
- **Live Evidence (from Phase 5.1, not re-run in master pass):**
  - Single synthetic English WAV (`"Hello, this is a SakhiBiz transcription test."`) â†’ **HTTP `200`**, `510 ms`, transcript `"Hello, this is a Sakibiz transcription test."`, 0 DB writes.
- **Human Multilingual Live (`npm run test:live:speech`):** **NOT TESTED** (no human recordings in `tests/live/recordings/`).
