import type { RecordBatch } from "apache-arrow";
import type { PushResult } from "../../../src/arrow";
import type { TabularCloseReason } from "../../../src/data";
import { RecordingBatchSink } from "../../support/arrow-doubles";
import { describeBatchSinkContract } from "../batch-sink.contract";

/** Refuses the very first push it ever gets, whatever its budget. */
class RefusesFirstPushSink extends RecordingBatchSink {
  private hasPushed = false;

  override push(batch: RecordBatch): PushResult {
    const result = super.push(batch);
    if (this.hasPushed) return result;
    this.hasPushed = true;
    return "over_budget";
  }
}

/** Forgets its budget: every push is fine. */
class IgnoresBudgetSink extends RecordingBatchSink {
  override push(batch: RecordBatch): PushResult {
    super.push(batch);
    return "ok";
  }
}

/** Weighs each batch alone against its budget, never what the result already retains. */
class PerBatchBudgetSink extends RecordingBatchSink {
  constructor(private readonly budget: number) {
    super();
  }

  override push(batch: RecordBatch): PushResult {
    super.push(batch);
    return batch.data.byteLength > this.budget ? "over_budget" : "ok";
  }
}

/** Keeps counting the previous result's bytes after a new one opens. */
class KeepsRetainedOnOpenSink extends RecordingBatchSink {
  private hasOpened = false;

  override open(): void {
    if (!this.hasOpened) super.open();
    this.hasOpened = true;
  }
}

/** Throws on a reset that comes before any result was opened. */
class ThrowsOnResetBeforeOpenSink extends RecordingBatchSink {
  private hasOpened = false;

  override open(): void {
    this.hasOpened = true;
    super.open();
  }

  override reset(): void {
    if (!this.hasOpened) throw new Error("reset before any open");
    super.reset();
  }
}

/** Throws on a close that comes before any result was opened. */
class ThrowsOnCloseBeforeOpenSink extends RecordingBatchSink {
  private hasOpened = false;

  override open(): void {
    this.hasOpened = true;
    super.open();
  }

  override close(reason: TabularCloseReason): void {
    if (!this.hasOpened) throw new Error("close before any open");
    super.close(reason);
  }
}

/** Refuses every batch after its first reset, even in a new result. */
class RetiresOnResetSink extends RecordingBatchSink {
  private isRetired = false;

  override reset(): void {
    this.isRetired = true;
    super.reset();
  }

  override push(batch: RecordBatch): PushResult {
    const result = super.push(batch);
    return this.isRetired ? "over_budget" : result;
  }
}

describeBatchSinkContract("RefusesFirstPushSink", (budget) => new RefusesFirstPushSink(budget));
describeBatchSinkContract("IgnoresBudgetSink", (budget) => new IgnoresBudgetSink(budget));
describeBatchSinkContract("PerBatchBudgetSink", (budget) => new PerBatchBudgetSink(budget));
describeBatchSinkContract("KeepsRetainedOnOpenSink", (budget) => new KeepsRetainedOnOpenSink(budget));
describeBatchSinkContract("ThrowsOnResetBeforeOpenSink", (budget) => new ThrowsOnResetBeforeOpenSink(budget));
describeBatchSinkContract("ThrowsOnCloseBeforeOpenSink", (budget) => new ThrowsOnCloseBeforeOpenSink(budget));
describeBatchSinkContract("RetiresOnResetSink", (budget) => new RetiresOnResetSink(budget));
