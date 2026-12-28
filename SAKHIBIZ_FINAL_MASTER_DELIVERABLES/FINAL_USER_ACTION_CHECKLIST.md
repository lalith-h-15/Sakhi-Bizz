# Final User Action Checklist

1. **Hosted development Supabase project:**
   - Run all 4 migrations in `supabase/migrations/` in timestamp order:
     1. `20261227120000_payment_journey.sql`
     2. `20261227180000_conversations_and_advances.sql`
     3. `20261228090000_demo_reset_guard.sql`
     4. `20261228150000_reversals.sql`
   - Insert your demo user into `private.demo_users`.
   - Run `supabase/verify.sql` and confirm **17/17 PASS**.
   - Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DEMO_EMAIL`, `HOSTED_DEV_PROJECT`, `HOSTED_DEMO_PASSWORD`, `HOSTED_OTHER_EMAIL`, `HOSTED_OTHER_PASSWORD` in `.env.local` and run `npm run test:hosted` (11 tests).
2. **Live Gemini verification:**
   - Run `npm run test:live` (8 multilingual prompts) and `npm run test:live:phase6` (10 sentences; prints responding model version).
3. **Live Sarvam multilingual verification:**
   - Place invented-data recordings (`kn_*.webm`, `hi_*.webm`, `en_*.webm` + optional `.txt` expected words) into `tests/live/recordings/` and run `npm run test:live:speech`.
4. **Physical Android phone (POCO X6 Pro):**
   - Deploy to Vercel over HTTPS and complete the full Phase 1, 2, 3, and 6 reversal checklist in `README.md`.
5. **Native language review:**
   - Have native Kannada and Hindi speakers review all strings in `lib/strings.ts` (including the 18 new Phase 6 reversal texts).
6. **Privacy & tier review before any pilot:**
   - Confirm Sarvam retention settings (`No retention`) and Gemini paid-tier terms (free tier allows human review); get legal review on consent text in `SAKHIBIZ_PHASE_5_5_PILOT_READINESS.md`.
