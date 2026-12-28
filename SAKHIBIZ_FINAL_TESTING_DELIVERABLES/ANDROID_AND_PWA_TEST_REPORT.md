# Android and PWA Test Report

**Status:** **NOT TESTED** (physical POCO X6 Pro unavailable). **Desktop Chromium mobile emulation:** **PASS** (`tests/e2e/device.spec.ts`, 15/15 tests).

- Manifest (`app/manifest.ts`): `name: "SakhiBiz"`, `display: "standalone"`, `start_url: "/"`, `192x192`, `512x512`, `maskable` icons.
- Tested in emulation: `audio/webm;codecs=opus`, `audio/mp4`, offline mid-recording, upload drop, `visibilitychange`, mic revoked, session expired, slow network, 10-recording memory check, navigation mic release, 48px tap targets at 320px/412px, keyboard-only journey, double-tap while thinking, cookie persistence, installability.
- **Required on POCO X6 Pro:** Deploy over HTTPS and complete the full Phase 1, 2, 3, and 6 reversal checklist in `README.md`.
