# Final User Action Checklist

1. **Hosted Supabase dev project:** Run all 4 migrations in order, insert demo user into `private.demo_users`, run `supabase/verify.sql` (expect `17/17 PASS`), configure `HOSTED_*` vars in `.env.local`, and run `npm run test:hosted` (11 tests).
2. **Live Gemini multilingual suites:** Run `npm run test:live` (8 prompts) and `npm run test:live:phase6` (10 sentences; prints responding model version).
3. **Live Sarvam multilingual recordings:** Add invented-data recordings to `tests/live/recordings/` (`kn_*`, `hi_*`, `en_*` + optional `.txt`) and run `npm run test:live:speech`.
4. **Physical Android device (POCO X6 Pro):** Deploy to Vercel HTTPS and execute the full Phase 1, 2, 3, and 6 reversal checklist in `README.md`.
5. **Native speaker review:** Have native Kannada and Hindi speakers verify `lib/strings.ts`.
6. **Privacy/tier sign-off:** Confirm Sarvam retention (`No retention`), Gemini paid-tier data terms, and legal review of pilot consent text.
