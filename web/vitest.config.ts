import path from "path";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "jsdom",
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // bun:test-only files (Section 20 per-phase contract tests, run via `bun test`
    // instead — see docs/aun-reasoning/test-commands.md) are excluded here since
    // vitest cannot resolve the bun:test module.
    exclude: [
      "src/**/*.browser.{test,spec}.{ts,tsx}",
      "src/lib/reasoningCore/**/*.test.ts",
      "src/lib/clarificationStore.contract.test.ts",
      "src/lib/clarificationProduction.test.ts",
    ],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
