import { join } from "node:path";
import { defineConfig } from "vitest/config";

// Only batteries-catch-breakage.test.ts runs this config, in a process of its own: every variant here is broken on
// purpose, so its cases are meant to fail. The main config never matches `*.breakage.ts`.
export default defineConfig({
  root: join(import.meta.dirname, "..", "..", ".."),
  test: { include: ["tests/contract/breakage/*.breakage.ts"] },
});
