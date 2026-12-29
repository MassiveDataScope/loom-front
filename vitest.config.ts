import { join } from "node:path";
import { defineConfig } from "vitest/config";

// Tests run on UTC's clock everywhere, as on CI: a test that assumes the machine's own zone fails here too.
// Set before Vitest starts its workers, which inherit it.
process.env.TZ = "UTC";

export default defineConfig({
  // The documented examples import the package by its published names; tests resolve them to the source.
  resolve: {
    alias: [
      { find: /^@massivedatascope\/loom-front\/([\w/]+)$/, replacement: join(import.meta.dirname, "src/$1/index.ts") },
    ],
  },
  test: {
    // No root `include`: with `extends: true` a project would add it to its own list and run every file twice.
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          include: ["tests/**/*.test.{ts,tsx}"],
          exclude: [
            "tests/unit/{ui,grid,react,query}/**",
            "tests/unit/charts/**/*.test.tsx",
            "tests/docs/**",
            "tests/contract/dist.test.ts",
          ],
        },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          include: [
            "tests/unit/{ui,grid,react,query}/**/*.test.{ts,tsx}",
            "tests/unit/charts/**/*.test.tsx",
            "tests/docs/**/*.test.{ts,tsx}",
          ],
        },
      },
    ],
    coverage: {
      provider: "v8",
      reporter: ["lcov", "text-summary"],
      reportsDirectory: "coverage",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["**/*.d.ts"],
      thresholds: { statements: 95, branches: 90, functions: 95, lines: 97 },
    },
  },
});
