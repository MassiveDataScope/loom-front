import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import lint from "@commitlint/lint";
import load from "@commitlint/load";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const REPOSITORY_SCOPES = ["ci", "docs", "deps", "deps-dev", "release"];

type Rules = Awaited<ReturnType<typeof load>>;

/**
 * The commit rules release-please reads (FR-001): commitlint.config.js checks every commit message and the pull
 * request title, so a message the next version and the changelog cannot read never reaches master.
 */
describe("the commit message rules", () => {
  let rules: Rules;

  beforeAll(async () => {
    rules = await load({}, { cwd: ROOT });
  });

  it("names every layer under src, plus the repository's own scopes", () => {
    const layers = readdirSync(join(ROOT, "src"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(join(ROOT, "src", entry.name, "index.ts")))
      .map((entry) => entry.name);

    expect(rules.rules["scope-enum"]?.[2]).toEqual([...layers, ...REPOSITORY_SCOPES]);
  });

  it.each([
    "feat(ui): add a tooltip",
    "feat(core,ui): add a notice center",
    "build(deps-dev): Bump vite from 7.3.8 to 8.4.0",
    "ci(deps): Bump the github-actions group with 3 updates",
    "chore: release 0.2.0",
    "build(release): stage releases on npm",
  ])("accepts %j", async (message) => {
    const outcome = await lint(message, rules.rules, { parserOpts: rules.parserPreset?.parserOpts ?? {} });

    expect(outcome.errors).toEqual([]);
  });

  it.each(["Update stuff", "feat(gridd): add a column", "feat: add a column."])("refuses %j", async (message) => {
    const outcome = await lint(message, rules.rules, { parserOpts: rules.parserPreset?.parserOpts ?? {} });

    expect(outcome.valid).toBe(false);
  });
});
