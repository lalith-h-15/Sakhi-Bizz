import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    include: ["tests/db/**/*.test.ts"],
    globalSetup: "tests/db/global-setup.ts",
    fileParallelism: false,
    testTimeout: 15_000,
    hookTimeout: 60_000,
  },
});
