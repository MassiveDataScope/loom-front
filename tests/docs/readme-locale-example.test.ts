import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Table, TimeUnit } from "apache-arrow";
import { recordBatchOf, timestampVector } from "../support/test-vectors";
import { Documentation } from "../support/documentation";
import { buffer } from "./readme-locale-example";

describe("the documented locale example", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-locale-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-locale-example.ts"), "utf8"),
    );
  });

  it("shows a number in the locale and keeps its exact text for the copy", () => {
    const batch = recordBatchOf({ amount: Float64Array.of(1234.5) });
    buffer.open(batch.schema);
    buffer.push(batch);

    const cell = buffer.cell(0, 0);

    expect({ text: cell.text, fullText: cell.fullText() }).toEqual({ text: "1234,5", fullText: "1234.5" });
  });

  it("shows a zoned timestamp in the guide's time zone", () => {
    const batch = new Table({ at: timestampVector([1782900000000n], TimeUnit.MILLISECOND, "UTC") }).batches[0];
    if (!batch) throw new Error("fixture has no batch");
    buffer.open(batch.schema);
    buffer.push(batch);

    expect(buffer.cell(0, 0).text).toBe("1 jul 2026, 12:00:00");
  });
});
