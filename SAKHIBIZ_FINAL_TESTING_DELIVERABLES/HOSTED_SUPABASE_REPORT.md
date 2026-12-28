# Hosted Supabase Report

**Status:** **BLOCKED**

- Neither `SUPABASE_URL` nor `HOSTED_DEV_PROJECT` is configured in this certification environment (nor in Phase 4.1 `.env.local`).
- Local `PostgreSQL 17.12` tests (`83/83`) do **not** count as hosted Supabase verification.
- **To unblock:**
  1. Create a dedicated Supabase development project.
  2. Apply all 4 migrations in `supabase/migrations/` in timestamp order.
  3. Insert the demo user into `private.demo_users`.
  4. Run `supabase/verify.sql` and confirm **17/17 PASS**.
  5. Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DEMO_EMAIL`, `HOSTED_DEV_PROJECT`, `HOSTED_DEMO_PASSWORD`, `HOSTED_OTHER_EMAIL`, `HOSTED_OTHER_PASSWORD` in `.env.local` and run `npm run test:hosted` (11 tests).
