import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const SOURCE = join(import.meta.dirname, "src");

const LAYERS = readdirSync(SOURCE, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(SOURCE, entry.name, "index.ts")))
  .map((entry) => entry.name);

/** release-please reads these messages to choose the next version and write the changelog. */
export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-enum": [2, "always", [...LAYERS, "ci", "docs", "deps", "deps-dev", "release"]],
    "subject-case": [0],
  },
};
