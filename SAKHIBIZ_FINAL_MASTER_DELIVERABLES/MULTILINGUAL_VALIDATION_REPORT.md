# Multilingual Validation Report

- **Configured Languages:** Kannada (`kn` / `kn-IN`), Hindi (`hi` / `hi-IN`), English (`en` / `en-IN`), plus Sarvam `codemix` mode for Kannada-English and Hindi-English speech.
- **UI Coverage:** Complete translation tables in `lib/strings.ts` for all 3 languages (including the 18 new Phase 6 reversal texts).
- **Automated Verification:** Language switching, `localStorage` persistence, `<html lang>`, Sarvam `language_code` forwarding, and responsive rendering at 360px/320px pass in unit & E2E tests.
- **Human Speech & Native Speaker Review:** **NOT TESTED**.
  - Required: consenting speakers reading invented Kannada, Hindi, English, Kannada-English, and Hindi-English sentences placed in `tests/live/recordings/`, plus native Kannada/Hindi speaker review of `lib/strings.ts`.
