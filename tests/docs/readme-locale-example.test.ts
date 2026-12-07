import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { recordBatchOf } from "../support/test-vectors";
import { buffer } from "./readme-locale-example";

const ROOT = join(import.meta.dirname, "..", "..");

describe("the README locale example", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block = /<!-- readme-locale-example:start -->\s*```ts\n([\s\S]*?)```\s*<!-- readme-locale-example:end -->/.exec(readme)?.[1];

    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-locale-example.ts"), "utf8"));
  });

  it("shows a number in the locale and keeps its exact text for the copy", () => {
    const batch = recordBatchOf({ amount: Float64Array.of(1234.5) });
    buffer.open(batch.schema);
    buffer.push(batch);

    const cell = buffer.cell(0, 0);

    expect({ text: cell.text, fullText: cell.fullText() }).toEqual({ text: "1234,5", fullText: "1234.5" });
  });
});
