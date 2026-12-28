# Security Audit Report

**Status:** **PASS** (demo scope â€” **0 Critical, 0 High, 0 Medium; 3 Low, 2 Informational**).

- **Static client bundle scan (`.next/static`):** `STATIC_BUNDLE_SECRET_HITS=0` (zero `SARVAM_API_KEY`, `GEMINI_API_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `DEMO_EMAIL`, `service_role`, or direct external AI/STT endpoints).
- **RLS & Authorization:** All 8 `public` tables have RLS enabled; direct writes blocked (`42501`); composite FKs enforce ownership; `private` schema closed; `public.reset_demo()` restricted to `private.demo_users`.
- **Fail-Closed APIs:** Both `confirm` and `reverse` require mandatory `expected` snapshots (`400 bad_input` / `409 stale`); streaming `readBoundedBody()` guards chunked uploads.
- **Open Low/Info items:** Per-instance in-memory rate limiter (`OBS-02`), CSP `'unsafe-inline'` (`OBS-03`), shared `DEMO_EMAIL` / no sign-out (`P6-06`), indefinite `turns.input_text` retention (`P6-05`), millisecond TOCTOU window on `confirm_turn()` (`OBS-05`, cannot corrupt money).
