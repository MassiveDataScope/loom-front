import { defineConfig } from "vitest/config";

/** Checks of the built package; run after `npm run build` with `npm run test:dist`. */
export default defineConfig({
  test: { include: ["tests/contract/dist.test.ts"], testTimeout: 60_000 },
});
