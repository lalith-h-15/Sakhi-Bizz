import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Real Gemini requests. Only `npm run test:live` uses this file.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/unit/empty.ts", import.meta.url)),
    },
  },
  test: { include: ["tests/live/**/*.test.ts"], testTimeout: 50_000 },
});
