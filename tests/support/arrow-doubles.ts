import type { RecordBatch } from "apache-arrow";
import type { BatchSink, PushResult } from "../../src/arrow";
import type { TabularCloseReason } from "../../src/data";

/**
 * In-memory `BatchSink` that records what its producer did, as `open`, `push:<first cell>` and `close:<reason>`.
 * A reset clears the record. It keeps a byte budget per result, as `ResultBuffer` does, counted batch by batch.
 */
export class RecordingBatchSink implements BatchSink {
  readonly events: string[] = [];
  resets = 0;
  /** Forces every push to answer this, whatever the budget. */
  pushResult: PushResult | undefined;
  private retainedBytes = 0;
  private isOverBudget = false;

  constructor(private readonly budgetBytes = Number.POSITIVE_INFINITY) {}

  open(): void {
    this.retainedBytes = 0;
    this.isOverBudget = false;
    this.events.push("open");
  }

  push(batch: RecordBatch): PushResult {
    this.events.push(`push:${String(batch.getChildAt(0)?.get(0))}`);
    if (this.pushResult) return this.pushResult;
    this.retainedBytes += batch.data.byteLength;
    this.isOverBudget ||= this.retainedBytes > this.budgetBytes;
    return this.isOverBudget ? "over_budget" : "ok";
  }

  close(reason: TabularCloseReason): void {
    this.events.push(`close:${reason}`);
  }

  reset(): void {
    this.resets += 1;
    this.events.length = 0;
    this.retainedBytes = 0;
    this.isOverBudget = false;
  }
}
