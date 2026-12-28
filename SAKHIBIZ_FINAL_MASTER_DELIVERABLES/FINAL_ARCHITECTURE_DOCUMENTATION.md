# Final Architecture Documentation

## Core Workflow

**Microphone â†’ Audio Recording (`useRecorder`) â†’ `/api/transcribe` â†’ Sarvam AI (`saaras:v4`, `codemix`) â†’ Transcript â†’ `/api/turns` â†’ Redaction (`removePrivateNumbers`) â†’ Gemini (`gemini-3.5-flash`, `responseJsonSchema`) â†’ Strict Zod Validation â†’ Deterministic Resolution (`lib/resolve.ts`, `lib/converse.ts`) â†’ Clarification or Confirmation Card (`ConfirmCard`) â†’ Explicit User Confirm (`POST /api/turns/[id]/confirm` with mandatory `expected` snapshot) â†’ PostgreSQL Atomic RPC (`confirm_turn`) â†’ Updated Today Dashboard (`/today`) â†’ Optional Non-Destructive Reversal (`POST /api/turns/[id]/reverse` â†’ `reverse_turn`).**

## Architectural Principles

- **AI never calculates balances or decides to save.** Gemini returns only structured entities (`intent`, `several_payments`, `is_advance`, `other_one`, `customer_name`, `customer_name_latin`, `order_item`, `amount_rupees`).
- **Integer paise everywhere (`bigint`).** Zero floating-point monetary arithmetic in the database or ledger.
- **Derived balances, never stored.** `order_balances` and `unused_advances` views (`security_invoker = true`) compute live balances from non-voided `payments` and `payment_allocations`.
- **Single lock ordering:** `conversation â†’ turn â†’ payments â†’ order` across `confirm_turn`, `correct_turn`, `cancel_turn`, `reverse_turn`, and `reset_demo_data` to prevent deadlocks.
- **Server-only secrets.** `env.ts`, `sarvam.ts`, `gemini.ts`, `ledger.ts`, `decide.ts`, `client-ip.ts`, `rate-limit.ts`, and `supabase/server.ts` all import `"server-only"`.
- **App routes:** `/`, `/sign-in`, `/today`, `/manifest.webmanifest`, `/api/transcribe`, `/api/turns`, `/api/turns/[id]/confirm`, `/api/turns/[id]/correct`, `/api/turns/[id]/cancel`, `/api/turns/[id]/reverse`, `/api/conversation/cancel`, `/api/demo/reset`.
