import { join } from "node:path";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const eslint = new ESLint({ cwd: ROOT });

/** The rules `code` breaks as the content of `file`, which has to exist for its types to be known. */
async function findings(file: string, code: string): Promise<(string | null)[]> {
  const [result] = await eslint.lintText(code, { filePath: join(ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId);
}

const BUTTON = "export const X = (save: () => Promise<void>) => <button onClick={save} />;";

describe("lint with types", () => {
  // The first file linted loads the types of the whole program, which takes a slow machine many seconds.
  beforeAll(() => findings("src/core/timer.ts", ""), 60_000);

  it.each([
    ["no-floating-promises", "export const run = (save: () => Promise<void>) => { save(); };"],
    ["no-misused-promises", "export const run = (save: () => Promise<void>) => [1].forEach(save);"],
    ["await-thenable", "export const run = async (size: number) => { await size; };"],
    ["switch-exhaustiveness-check", 'export const run = (is: "a" | "b") => { switch (is) { case "a": return 1; } };'],
  ])("refuses in the library what breaks %s", async (rule, code) => {
    expect(await findings("src/core/timer.ts", code)).toEqual([`@typescript-eslint/${rule}`]);
  });

  it("lets a promise go on its own when it says so", async () => {
    const code = "export const run = (save: () => Promise<void>) => { void save(); };";
    expect(await findings("src/core/timer.ts", code)).toEqual([]);
  });

  it("leaves async handlers to products, not to the library", async () => {
    expect(await findings("src/ui/Button.tsx", BUTTON)).toEqual(["@typescript-eslint/no-misused-promises"]);
    expect(await findings("tests/docs/readme-example.tsx", BUTTON)).toEqual([]);
  });
});
