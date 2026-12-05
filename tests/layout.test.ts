import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SourceTree } from "./support/source-tree";

const SRC = join(import.meta.dirname, "..", "src");

const TEST_FILE = /\.(test|spec|test-utils)\.(ts|tsx)$/;

describe("the core's layout", () => {
  it("keeps tests out of src: they live under tests/, mirroring it", () => {
    expect(new SourceTree(SRC).files((name) => TEST_FILE.test(name))).toEqual([]);
  });
});
