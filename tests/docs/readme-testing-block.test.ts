import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Documentation } from "../support/documentation";

describe("the documented testing example", () => {
  it("is exactly the test file that runs the battery", () => {
    expect(Documentation.ofRepository().example("readme-testing-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-testing-example.test.ts"), "utf8"),
    );
  });
});
