import { tableFromArrays } from "apache-arrow";
import { describe, expect, it } from "vitest";
import type { BatchSink } from "../../src/arrow";

/** Builds a sink that retains at most `budgetBytes` of one result. */
export type BatchSinkFactory = (budgetBytes: number) => BatchSink;

/** Room for every batch these cases push. */
const AMPLE_BUDGET = 1024 * 1024;

/** What every `BatchSink` promises (its TSDoc, and what `ArrowQueryController` relies on), for the double and `ResultBuffer`. */
export function describeBatchSinkContract(name: string, makeSink: BatchSinkFactory): void {
  describe(`${name} honours the BatchSink contract`, () => {
    const table = tableFromArrays({ id: Int32Array.of(1, 2, 3) });
    const [batch] = table.batches;
    if (!batch) throw new Error("the fixture table has no batch");

    it("never throws on a push before open", () => {
      expect(() => makeSink(AMPLE_BUDGET).push(batch)).not.toThrow();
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

    it("never throws on close or reset, whatever came before", () => {
      const sink = makeSink(AMPLE_BUDGET);
      expect(() => {
        sink.close("complete");
        sink.reset();
        sink.open(table.schema);
        sink.close("incomplete");
        sink.close("complete");
        sink.reset();
        sink.reset();
      }).not.toThrow();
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
