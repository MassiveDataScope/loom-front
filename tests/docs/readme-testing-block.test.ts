import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");

describe("the README testing example", () => {
  it("is exactly the test file that runs the battery", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block =
      /<!-- readme-testing-example:start -->\s*```ts\n([\s\S]*?)```\s*<!-- readme-testing-example:end -->/.exec(
        readme,
      )?.[1];
    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-testing-example.test.ts"), "utf8"));
  });
});
