import { defineConfig } from "@playwright/test";
import { generateKeyPairSync } from "node:crypto";
import { APP, APP_PORT, FAKE } from "./tests/e2e/ports.mjs";

/** With E2E_REUSE=1 the stand-ins and the app may already be running, which saves the build between runs. */
const reuseExistingServer = process.env.E2E_REUSE === "1";

export default defineConfig({
  testDir: "tests/e2e",
  // The public sample changes what a visitor who is not signed in gets, so it runs on its own server settings.
  testMatch: process.env.E2E_PUBLIC === "1" ? "public.spec.ts" : "*.spec.ts",
  testIgnore: process.env.E2E_PUBLIC === "1" ? [] : ["public.spec.ts"],
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: APP,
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
      url: `${FAKE}/health`,
      reuseExistingServer,
      timeout: 60_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    },
    {
      command: `npm run build && npx next start -p ${APP_PORT}`,
      url: `${APP}/sign-in`,
      reuseExistingServer,
      timeout: 120_000,
      env: {
        // Set E2E_SUPABASE_URL to run against Supabase's own programs on this computer. Never a hosted project.
        SUPABASE_URL: process.env.E2E_SUPABASE_URL ?? FAKE,
        SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
        DEMO_EMAIL: "demo@example.com",
        ...(process.env.E2E_PUBLIC === "1" && { DEMO_PASSWORD: "demo-pass" }),
        SARVAM_API_KEY: "secret-sarvam-key",
        SARVAM_BASE_URL: FAKE,
        GEMINI_API_KEY: "secret-gemini-key",
        GEMINI_BASE_URL: FAKE,
        SAKHIBIZ_E2E_MODE: "1",
        // Made anew for each run, so there is no key in the repository.
        PASSPORT_SIGNING_KEY: generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"),
      },
    },
  ],
});
