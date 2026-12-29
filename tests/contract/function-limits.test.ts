import { join } from "node:path";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const eslint = new ESLint({ cwd: ROOT });

/** Code made to measure, and what the lint says of it. */
class Snippet {
  private constructor(private readonly code: string) {}

  /** One function of so many lines, its first and last included. */
  static ofLines(lines: number, body = "  add(1);"): Snippet {
    const inside = Array<string>(lines - 2).fill(body);
    return new Snippet(["export const run = (add: (size: number) => void) => {", ...inside, "};"].join("\n"));
  }

  /** One function of that complexity: each `if` adds one path to the first. */
  static ofComplexity(complexity: number): Snippet {
    const branches = Array.from({ length: complexity - 1 }, (_, at) => `if (size === ${at}) return ${at};`);
    return new Snippet(`export const run = (size: number) => { ${branches.join(" ")} return -1; };`);
  }

  /** The same function, called where it is written. */
  calledAtOnce(): Snippet {
    return new Snippet(this.code.replace("= (", "= ((").replace(/};$/, "})(() => undefined);"));
  }

  /** The rules it breaks as the content of `file`. */
  async brokenIn(file: string): Promise<(string | null)[]> {
    const [result] = await eslint.lintText(this.code, { filePath: join(ROOT, file) });
    return (result?.messages ?? []).map((message) => message.ruleId);
  }
}

describe("function limits", () => {
  // The first file linted loads the types of the whole program, which takes a slow machine many seconds.
  beforeAll(() => Snippet.ofLines(2).brokenIn("src/core/timer.ts"), 60_000);

  it.each(["src/core/timer.ts", "playground/main.tsx"])("holds a function in %s to 50 lines", async (file) => {
    expect(await Snippet.ofLines(50).brokenIn(file)).toEqual([]);
    expect(await Snippet.ofLines(51).brokenIn(file)).toEqual(["max-lines-per-function"]);
  });

  it("counts a function that calls itself at once", async () => {
    const code = Snippet.ofLines(51).calledAtOnce();
    expect(await code.brokenIn("src/core/timer.ts")).toEqual(["max-lines-per-function"]);
  });

  it("does not count blank lines and comments", async () => {
    expect(await Snippet.ofLines(50, "  // Why.\n\n  add(1);").brokenIn("src/core/timer.ts")).toEqual([]);
  });

  it("holds a function to a complexity of 10", async () => {
    expect(await Snippet.ofComplexity(10).brokenIn("src/core/timer.ts")).toEqual([]);
    expect(await Snippet.ofComplexity(11).brokenIn("src/core/timer.ts")).toEqual(["complexity"]);
  });

  it("lets a battery hold all its tests in one function", async () => {
    expect(await Snippet.ofLines(80).brokenIn("src/testing/vitest/event-stream.contract.ts")).toEqual([]);
  });
});
