import { Dictionary, Int32, Table, TimeUnit, Utf8, vectorFromArray, type Vector } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { ResultBuffer } from "../../../src/arrow";
import { decimalVector, recordBatchOf, timestampVector } from "../../support/test-vectors";

/** A buffer holding one column, `value`. */
function bufferOf(value: Vector): ResultBuffer {
  const table = new Table({ value });
  const buffer = new ResultBuffer();
  buffer.open(table.schema);
  for (const batch of table.batches) buffer.push(batch);
  return buffer;
}

describe("ResultBuffer as a tabular source", () => {
  it.each<[string, Vector, number | null]>([
    ["a decimal", decimalVector([-1050n], 38, 2), -10.5],
    ["seconds", timestampVector([1782900000n], TimeUnit.SECOND, "UTC"), 1782900000000],
    ["nanoseconds before 1970", timestampVector([-1n], TimeUnit.NANOSECOND), -1],
    ["a dictionary of texts", vectorFromArray(["a"], new Dictionary(new Utf8(), new Int32())), null],
    ["a dictionary of numbers", vectorFromArray([7], new Dictionary(new Int32(), new Int32())), 7],
  ])("gives the position of %s", (_, vector, expected) => {
    expect(bufferOf(vector).numberAt(0, 0)).toBe(expected);
  });

  it("finds the position in the right batch", () => {
    const buffer = new ResultBuffer();
    const [first, second] = [recordBatchOf({ n: Int32Array.of(1, 2) }), recordBatchOf({ n: Int32Array.of(3) })];
    buffer.open(first.schema);
    buffer.push(first);
    buffer.push(second);
    expect([0, 1, 2].map((row) => buffer.numberAt(row, 0))).toEqual([1, 2, 3]);
  });

  it("gives a new result its own columns, even with the same schema", () => {
    const buffer = bufferOf(vectorFromArray([1], new Int32()));
    const { columns, schema } = buffer;
    if (!schema) throw new Error("the buffer has no schema");
    buffer.open(schema);
    expect(buffer.columns).not.toBe(columns);
    expect(columns).toEqual([{ name: "value", type: "Int32", isNullable: true }]);
  });

  it("has no columns after a reset, even when nobody read those of the last result", () => {
    const buffer = bufferOf(vectorFromArray([1], new Int32()));
    const { columns, schema } = buffer;
    if (!schema) throw new Error("the buffer has no schema");
    expect(columns).toHaveLength(1);
    buffer.open(schema);
    buffer.reset();
    expect(buffer.columns).toEqual([]);
  });
});
