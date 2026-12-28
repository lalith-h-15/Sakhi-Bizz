import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: "http://localhost:3100",
    // Bundled Chromium by default. Set PLAYWRIGHT_CHANNEL=chrome to use an installed Chrome.
    channel: process.env.PLAYWRIGHT_CHANNEL,
    // A small Android screen.
    viewport: { width: 360, height: 640 },
    hasTouch: true,
    isMobile: true,
    permissions: ["microphone"],
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  },
  webServer: [
    {
      command: "node tests/e2e/fake-services.mjs",
      url: "http://localhost:4010/health",
      timeout: 60_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    },
    {
      command: "npm run build && npx next start -p 3100",
      url: "http://localhost:3100/sign-in",
      timeout: 120_000,
      env: {
        // Set E2E_SUPABASE_URL to run against Supabase's own programs on this computer. Never a hosted project.
        SUPABASE_URL: process.env.E2E_SUPABASE_URL ?? "http://localhost:4010",
        SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
        DEMO_EMAIL: "demo@example.com",
        SARVAM_API_KEY: "secret-sarvam-key",
        SARVAM_BASE_URL: "http://localhost:4010",
        GEMINI_API_KEY: "secret-gemini-key",
        GEMINI_BASE_URL: "http://localhost:4010",
        SAKHIBIZ_E2E_MODE: "1",
      },
    },
  ],
});
