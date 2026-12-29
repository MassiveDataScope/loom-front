import type { TabularSnapshot } from "../data/index.js";
import { DEFAULT_GRID_LABELS } from "../grid/labels.js";
import { ShownStatus, type GridStatusInput } from "../grid/shown-status.js";
import type { ChartLabels } from "./labels.js";

/** The kind of status a source stands for when the host says nothing. */
const SOURCE_KINDS: Partial<Record<TabularSnapshot["completeness"], GridStatusInput["kind"]>> = {
  idle: "idle",
  open: "running",
};

export interface FrameStateOptions {
  readonly snapshot: TabularSnapshot;
  /** The host's view of the execution. */
  readonly status: GridStatusInput | undefined;
  readonly labels: ChartLabels;
  /** Whether there is anything drawn to explore. */
  readonly hasData: boolean;
  /** Whether a drawing from before is still in place. */
  readonly hasDrawing: boolean;
  /** Why the chart itself will not draw these rows. */
  readonly refusal: string | undefined;
}

/** What a chart says about its rows around the drawing. */
export class FrameState {
  /** The execution as the table of rows is told it. */
  readonly host: GridStatusInput;
  private readonly status: ShownStatus;

  constructor(private readonly options: FrameStateOptions) {
    const { snapshot, status } = options;
    this.host = status ?? { kind: SOURCE_KINDS[snapshot.completeness] ?? "complete" };
    const { refusal } = options;
    this.status =
      refusal === undefined
        ? ShownStatus.from(this.host, snapshot.completeness, snapshot.error?.message)
        : ShownStatus.from({ kind: "failed", message: refusal }, "failed");
  }

  get kind(): GridStatusInput["kind"] {
    return this.status.kind;
  }

  /** Why, when something knows. */
  get message(): string | undefined {
    return this.status.message;
  }

  get notice(): string | null {
    const { incomplete, truncated, overBudget, failed, cancelled, refused } = this.options.labels;
    if (this.options.refusal !== undefined) return refused;
    return this.status.noticeText({ ...DEFAULT_GRID_LABELS, incomplete, truncated, overBudget, failed, cancelled });
  }

  /** What the picture of the chart says while rows are on their way; empty once they are all there. */
  get loadingText(): string {
    return this.status.isRunning ? this.options.labels.running : "";
  }

  /** What is drawn is from before: the rows it shows have left, or are about to be replaced. */
  get isStale(): boolean {
    const { hasData, hasDrawing, snapshot } = this.options;
    return this.status.isRunning && hasDrawing && (!hasData || snapshot.completeness !== "open");
  }

  /** A live source runs for ever: busy is only the wait for something current to look at. */
  get isBusy(): boolean {
    return this.status.isRunning && (!this.options.hasData || this.isStale);
  }

  /** Said in place of a drawing there will not be. */
  get emptyText(): string | null {
    const { hasData, labels } = this.options;
    if (hasData || this.status.isRunning || this.notice !== null) return null;
    return this.status.isIdle ? labels.idle : labels.empty;
  }
}
