# Accessibility Report

**Status:** **PASS** (automated/emulated checks). **Screen reader (TalkBack / NVDA):** **NOT TESTED**.

- Mic button uses `aria-disabled` (not `disabled`) to preserve keyboard focus to stop recording (`components/talk.tsx:201-208`).
- `4px` high-contrast `:focus-visible` outlines, `>=48px` tap targets at 320px/412px, `aria-live="polite"` result announcements, `prefers-reduced-motion` support.
- Whole journey verified keyboard-only in `tests/e2e/device.spec.ts:188` and reversal flow keyboard-tested in `tests/e2e/reversal.spec.ts:125`.
