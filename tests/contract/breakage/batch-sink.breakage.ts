import type { RecordBatch } from "apache-arrow";
import type { PushResult, SinkCloseReason } from "../../../src/arrow";
import { RecordingBatchSink } from "../../support/arrow-doubles";
import { describeBatchSinkContract } from "../batch-sink.contract";

/** Throws on a push that comes before any open. */
class ThrowsBeforeOpenSink extends RecordingBatchSink {
  private isOpen = false;

  override open(): void {
    this.isOpen = true;
    super.open();
  }

  override push(batch: RecordBatch): PushResult {
    if (!this.isOpen) throw new Error("push before open");
    return super.push(batch);
  }
}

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

/** Throws on a close that comes when no result is open. */
class ThrowsOnStrayCloseSink extends RecordingBatchSink {
  private isOpen = false;

  override open(): void {
    this.isOpen = true;
    super.open();
  }

  override close(reason: SinkCloseReason): void {
    if (!this.isOpen) throw new Error("close without an open result");
    this.isOpen = false;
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

describeBatchSinkContract("ThrowsBeforeOpenSink", (budget) => new ThrowsBeforeOpenSink(budget));
describeBatchSinkContract("RefusesFirstPushSink", (budget) => new RefusesFirstPushSink(budget));
describeBatchSinkContract("IgnoresBudgetSink", (budget) => new IgnoresBudgetSink(budget));
describeBatchSinkContract("ThrowsOnStrayCloseSink", (budget) => new ThrowsOnStrayCloseSink(budget));
describeBatchSinkContract("RetiresOnResetSink", (budget) => new RetiresOnResetSink(budget));
