import { configDefaults, defineConfig } from "vitest/config";

// Unit tests only. e2e/ holds the Playwright browser tests (npm run e2e).
// Kept apart from vite.config.ts: Vitest 3's types target an older Vite than this build.
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, "e2e/**"] },
});
