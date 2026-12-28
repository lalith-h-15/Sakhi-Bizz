import { defineConfig } from "vitest/config";

// A real Supabase project. Only `npm run test:hosted` uses this file.
export default defineConfig({ test: { include: ["tests/hosted/**/*.test.ts"], fileParallelism: false, testTimeout: 30_000, hookTimeout: 60_000 } });
