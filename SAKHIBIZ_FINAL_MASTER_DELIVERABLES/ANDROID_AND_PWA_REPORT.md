# Android and PWA Report

- **Manifest (`app/manifest.ts`):** `name: "SakhiBiz"`, `display: "standalone"`, `start_url: "/"`, `theme_color: "#14493f"`, `background_color: "#f3f6f1"`, `192x192`, `512x512`, and `512x512` `maskable` icons.
- **Desktop Chromium Mobile Emulation:** Verified in `tests/e2e/device.spec.ts` (15 tests covering `audio/webm;codecs=opus`, `audio/mp4`, offline mid-recording, upload drop, `visibilitychange` backgrounding, navigation mic release, 48px tap targets at 320px/412px, keyboard-only journey with `aria-disabled`, double-tap while thinking, cookie persistence, and installability).
- **Physical Android Device (POCO X6 Pro):** **NOT TESTED** â€” requires HTTPS Vercel deployment and manual execution of the README checklist.
