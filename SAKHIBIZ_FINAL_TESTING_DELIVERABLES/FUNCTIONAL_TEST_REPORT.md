# Functional Test Report

**Status:** **PASS** (automated functional coverage; live/hosted/physical-device checks tracked separately).

- **Authentication:** Wrong password, unconfirmed demo user, forged JWT, missing/expired session, and cross-user isolation all verified.
- **Voice Recording & Transcription:** Start/stop, 29.5s auto-stop, 600ms min duration, 3 MiB client+server cap, chunked upload cap, `audio/webm;codecs=opus` & `audio/mp4`, `audio/wav` rejected on upload, synchronous `stop()` throw recovery, 3s overdue fallback, `visibilitychange` background stop, navigation mic release, typed fallback.
- **Conversations & Clarifications:** Multi-turn state, versioned stale-choice rejection, duplicate customer names (`Lakshmi` Gandhi Nagar vs Jayanagar), unclear amount, new-subject restart notice, 30-min expiry, reload recovery, keyboard-only `aria-disabled` mic button.
- **Payments, Advances & Reversals:** Exact/partial/multiple payments, overpayment split choice, standalone advance, FIFO allocation, non-destructive `reverse_turn()` with mandatory reason and `advance_in_use` blocking, Today dashboard totals.
