import { tableFromArrays, type RecordBatch } from "apache-arrow";
import { describe, expect, it } from "vitest";
import type { BatchSink } from "../../src/arrow";

/** Builds a sink that retains at most `budgetBytes` of one result. */
export type BatchSinkFactory = (budgetBytes: number) => BatchSink;

/** Room for every batch these cases push. */
const AMPLE_BUDGET = 1024 * 1024;
/** 64 KiB: room for 10 batches of 4 KiB by any fair count of their bytes, never for 64 of them. */
const SMALL_BUDGET = 64 * 1024;
const BATCHES_UNDER_SMALL_BUDGET = 10;
const BATCHES_OVER_SMALL_BUDGET = 64;

/** What every `BatchSink` promises (its TSDoc, and what `ArrowQueryController` relies on), for the double and `ResultBuffer`. */
export function describeBatchSinkContract(name: string, makeSink: BatchSinkFactory): void {
  describe(`${name} honours the BatchSink contract`, () => {
    const table = tableFromArrays({ id: Int32Array.of(1, 2, 3) });
    const [batch] = table.batches;
    if (!batch) throw new Error("the fixture table has no batch");
    /** Batches of 4 KiB each, every one over its own buffer, so no sink can count two of them as one. */
    const separateBatches = (count: number): RecordBatch[] =>
      Array.from({ length: count }, (_, index) => {
        const [separate] = tableFromArrays({ id: new Int32Array(1024).fill(index) }).batches;
        if (!separate) throw new Error("the fixture table has no batch");
        return separate;
      });

    it("answers ok to a push within its budget", () => {
      const sink = makeSink(AMPLE_BUDGET);
      sink.open(table.schema);
      expect(sink.push(batch)).toBe("ok");
    });

    it("answers over_budget once a push exceeds its budget, and to every push after it", () => {
      const sink = makeSink(0);
      sink.open(table.schema);
      expect([sink.push(batch), sink.push(batch)]).toEqual(["over_budget", "over_budget"]);
    });

    it("counts every push of a result against its budget, not each batch alone", () => {
      const sink = makeSink(SMALL_BUDGET);
      sink.open(table.schema);
      const results = separateBatches(BATCHES_OVER_SMALL_BUDGET).map((separate) => sink.push(separate));
      expect(results.at(-1)).toBe("over_budget");
    });

    it("releases what it retained when a new result opens", () => {
      const sink = makeSink(SMALL_BUDGET);
      sink.open(table.schema);
      separateBatches(BATCHES_UNDER_SMALL_BUDGET).forEach((separate) => sink.push(separate));
      sink.open(table.schema);
      expect(separateBatches(BATCHES_UNDER_SMALL_BUDGET).map((separate) => sink.push(separate))).not.toContain(
        "over_budget",
      );
    });

    it("never throws on a reset, even before any open", () => {
      expect(() => makeSink(AMPLE_BUDGET).reset()).not.toThrow();
    });

    it("never throws on a close, even before any open", () => {
      expect(() => makeSink(AMPLE_BUDGET).close("incomplete")).not.toThrow();
    });

    it("accepts batches again after a reset and a new open", () => {
      const sink = makeSink(AMPLE_BUDGET);
      sink.open(table.schema);
      sink.push(batch);
      sink.reset();
      sink.open(table.schema);
      expect(sink.push(batch)).toBe("ok");
    });
  });
}
