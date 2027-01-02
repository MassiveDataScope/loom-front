import type { QueryExecution } from "../arrow/query-execution.js";
import type { TabularSnapshot } from "../data/index.js";
import type { GridLabels } from "./labels.js";

export const GRID_STATUS_KINDS = [
  "idle",
  "running",
  "complete",
  "incomplete",
  "truncated",
  "over_budget",
  "failed",
  "cancelled",
] as const;
export type GridStatusKind = (typeof GRID_STATUS_KINDS)[number];

/** The label each notice reads: the kinds that say the rows on screen are not a complete, successful answer. */
const NOTICE_LABELS = {
  incomplete: "incomplete",
  truncated: "truncated",
  over_budget: "overBudget",
  failed: "failed",
  cancelled: "cancelled",
} as const satisfies Partial<Record<GridStatusKind, keyof GridLabels>>;
export type GridNoticeKind = keyof typeof NOTICE_LABELS;
export const GRID_NOTICE_KINDS = Object.keys(NOTICE_LABELS) as readonly GridNoticeKind[];

/** The host's view of the execution; `ShownStatus.fromExecution` builds it from an `ArrowQueryController`'s state. */
export interface GridStatusInput {
  readonly kind: GridStatusKind;
  readonly message?: string | undefined;
}

/**
 * What the grid shows: the host's status, unless the source knows better. A source that failed or ran out of budget
 * shows it, and an incomplete source never shows as `complete`.
 */
export class ShownStatus implements GridStatusInput {
  private constructor(
    readonly kind: GridStatusKind,
    readonly message: string | undefined,
  ) {}

  /** What a source says of itself, for a host that says nothing: one still open is running. */
  static ofCompleteness(completeness: TabularSnapshot["completeness"]): GridStatusInput {
    return { kind: completeness === "open" ? "running" : completeness };
  }

  /** @param failure - What the source says went wrong; the host's own message goes before it. */
  static from(host: GridStatusInput, completeness: TabularSnapshot["completeness"], failure?: string): ShownStatus {
    if (completeness === "failed") return new ShownStatus("failed", host.message ?? failure);
    if (completeness === "over_budget") return new ShownStatus("over_budget", host.message);
    if (completeness === "incomplete" && host.kind === "complete") return new ShownStatus("incomplete", host.message);
    return new ShownStatus(host.kind, host.message);
  }

  /** The grid's view of a controller state; exhaustive, so a new execution kind fails to compile here. */
  static fromExecution(execution: QueryExecution): GridStatusInput {
    switch (execution.kind) {
      case "idle":
        return { kind: "idle" };
      case "starting":
      case "streaming":
      case "cancelling":
        return { kind: "running" };
      case "completed":
        return { kind: execution.status.isTruncated ? "truncated" : "complete" };
      case "failed":
        return {
          kind: execution.error.code === "stream_incomplete" ? "incomplete" : "failed",
          message: execution.error.message,
        };
      case "cancelled":
        return { kind: "cancelled" };
      default: {
        const unreachable: never = execution;
        return unreachable;
      }
    }
  }

  get isIdle(): boolean {
    return this.kind === "idle";
  }

  get isRunning(): boolean {
    return this.kind === "running";
  }

  /** A finished, whole answer that has no rows, as opposed to rows not arrived or not shown. */
  isEmptyAnswer(rowCount: number): boolean {
    return rowCount === 0 && this.kind === "complete";
  }

  /** The text of the notice this status calls for, or `null` when the rows are the whole answer or still coming. */
  noticeText(labels: Pick<GridLabels, (typeof NOTICE_LABELS)[GridNoticeKind]>): string | null {
    return ShownStatus.isNotice(this.kind) ? labels[NOTICE_LABELS[this.kind]] : null;
  }

  private static isNotice(kind: GridStatusKind): kind is GridNoticeKind {
    return Object.hasOwn(NOTICE_LABELS, kind);
  }
}
