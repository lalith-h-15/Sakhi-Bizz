# SakhiBiz â€” Phase 8: Final Action Checklist

## Before Physical POCO X6 Pro Testing

1. [ ] **Re-run `npm run test:live:phase6`** after Gemini per-minute quota resets (verify 10/10 sentences pass without `429`/`503`).
2. [ ] **Collect 10 real human recordings** into `tests/live/recordings/` (English, Kannada, Hindi, Kannada-English code-mix, Hindi-English code-mix) with matching `.txt` transcripts per `tests/live/recordings/README.md`, then run `npm run test:live:speech`.
3. [ ] **Execute one full live end-to-end journey** (real voice â†’ Sarvam â†’ Gemini â†’ clarification/confirm â†’ hosted Supabase â†’ Today â†’ reversal) using invented customer/amount data.

## Before Supervised Field Pilot

4. [ ] Complete physical **POCO X6 Pro** testing (PWA install, Android Chrome microphone permissions, lock-screen/visibility handling, noisy-room audio, slow mobile network).
5. [ ] Move Gemini & Sarvam API keys to appropriate paid/reliable quota tiers to eliminate free-tier `429` throttling.
6. [ ] Decide whether pilot users need individual Supabase accounts instead of shared `DEMO_EMAIL`.

## Before Production Deployment

7. [ ] Replace in-memory rate limiter with distributed store (e.g., Upstash Redis / edge WAF) and add challenge protection on sign-in.
8. [ ] Migrate CSP in `next.config.ts` from `'unsafe-inline'` to per-request nonces.
9. [ ] Configure production monitoring/alerting, verified Supabase backups/PITR, and documented data retention/deletion policy.
