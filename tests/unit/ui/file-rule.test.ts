import { describe, expect, it } from "vitest";
import { FileRule } from "../../../src/ui/file-rule";

/** A file of a given name, type and size. */
class Picked {
  static of(name: string, type = "", bytes = 1): File {
    return new File(["x".repeat(bytes)], name, { type });
  }
}

const CSV = Picked.of("list.csv", "text/csv");
const PHOTO = Picked.of("me.PNG", "image/png");

describe("FileRule", () => {
  it("refuses nothing when it asks for nothing", () => {
    expect(new FileRule().refusalOf([CSV, PHOTO])).toBeUndefined();
  });

  it.each([
    ["an extension", ".csv", CSV],
    ["an extension in other capitals", ".Png", PHOTO],
    ["an exact type", "text/csv", CSV],
    ["a type in other capitals", "TEXT/CSV", CSV],
    ["a family of types", "image/*", PHOTO],
    ["any one of a list with spaces", " .xlsx , text/csv ", CSV],
    ["an extension of a file the system gives no type", ".csv", Picked.of("list.CSV")],
  ])("takes a file by %s", (_case, accept, file) => {
    expect(new FileRule(accept).refusalOf([file])).toBeUndefined();
  });

  it.each([
    ["another extension", ".csv", PHOTO],
    ["the extension without its dot in the name", ".csv", Picked.of("csv")],
    ["another type", "text/csv", PHOTO],
    ["another family", "image/*", CSV],
    ["a family and a file with no type", "image/*", Picked.of("me")],
  ])("refuses a file of %s as of the wrong type", (_case, accept, file) => {
    expect(new FileRule(accept).refusalOf([file])).toEqual({ reason: "wrongType", file });
  });

  it("takes a file of exactly the limit and refuses one byte more, saying the limit", () => {
    const rule = new FileRule(undefined, 3);
    const heavy = Picked.of("list.csv", "text/csv", 4);

    expect(rule.refusalOf([Picked.of("list.csv", "text/csv", 3)])).toBeUndefined();
    expect(rule.refusalOf([heavy])).toEqual({ reason: "tooLarge", file: heavy, maxBytes: 3 });
  });

  it("names the first file of several that does not do, whatever follows it", () => {
    const heavy = Picked.of("big.csv", "text/csv", 9);

    expect(new FileRule(".csv", 3).refusalOf([Picked.of("a.csv"), heavy, PHOTO])).toEqual({
      reason: "tooLarge",
      file: heavy,
      maxBytes: 3,
    });
  });
});
