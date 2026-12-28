# End-to-End Integration Report

## Automated E2E (Real `PostgreSQL 17.12` + Mocked Auth/Sarvam/Gemini)
- **Command:** `npm run test:e2e`
- **Exit code:** `0`
- **Result:** **`108/108` passed** (`4.6m`, bundled Chromium)
- **Suites verified:**
  - `audio.spec.ts` (6), `conversation.spec.ts` (12), `device.spec.ts` (15), `hardening.spec.ts` (1), `journey.spec.ts` (18), `payment.spec.ts` (13), `reliability.spec.ts` (12), `reversal.spec.ts` (6), `scenarios.spec.ts` (19: Aâ€“L3), `security.spec.ts` (6: XSS, SQLi, CSRF, auth, malformed/oversized, unconfirmed card).
- **Ten-recording memory check (`device.spec.ts:129`):** `3.9, 4.1, 4.1, 4.1, 4.2, 4.2, 4.2, 4.3, 4.3, 4.3 MB` â€” stable, zero open mic tracks.

## Real-Service End-to-End Integration
- **Status:** **`BLOCKED`** (not yet executed against real hosted Supabase + live Sarvam + live Gemini together).
- Mocked tests do **not** count as real-service integration `PASS`.
