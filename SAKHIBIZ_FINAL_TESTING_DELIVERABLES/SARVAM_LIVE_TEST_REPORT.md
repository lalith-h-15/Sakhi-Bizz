# Sarvam Live Test Report

**Status:** **PARTIAL** (1 synthetic English WAV verified in prior Phase 5.1; human multilingual recordings **NOT TESTED**).

- Endpoint: `POST https://api.sarvam.ai/speech-to-text`, model `saaras:v4`, mode `codemix`, languages `kn-IN`, `hi-IN`, `en-IN`, timeout `20,000 ms`.
- Automated unit verification: `tests/unit/sarvam.test.ts` (**18/18 passed**) + `tests/unit/transcribe-route.test.ts` (**6/6 passed**).
- Prior live evidence (Phase 5.1): synthetic English WAV (`"Hello, this is a SakhiBiz transcription test."`) â†’ HTTP `200`, `510 ms`, transcript `"Hello, this is a Sakibiz transcription test."`, 0 DB writes.
- Recordings in `tests/live/recordings/`: **0 audio files present** (human multilingual testing `NOT TESTED`).
