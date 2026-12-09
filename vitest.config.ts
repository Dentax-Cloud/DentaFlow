import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    include: ["src/tests/**/*.test.ts"],
    // Several page-client component tests dynamically `await import()` a large
    // top-level component tree (billing-client, clinical-client, chair-setup-client,
    // sidebar.tsx) inside their first test. The one-time cold transform of that
    // import graph has been observed to take close to or just over the 5s vitest
    // default on a loaded/slower machine, which then fails only the first test in
    // the file (subsequent tests reuse the cached module and run in well under a
    // second). Raised rather than special-cased per test, since it's a cold-start
    // compile cost, not a runtime behavior difference, and would otherwise flake
    // on any sufficiently slow or busy machine.
    testTimeout: 20000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
