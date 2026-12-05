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

/** The kinds that say the rows on screen are not a complete, successful answer. */
export const GRID_NOTICE_KINDS = [
  "incomplete",
  "truncated",
  "over_budget",
  "failed",
  "cancelled",
] as const satisfies readonly GridStatusKind[];
export type GridNoticeKind = (typeof GRID_NOTICE_KINDS)[number];

/**
 * The host's view of the execution. The grid adds what only its buffer knows: a buffer that ran out of budget
 * shows `over_budget`, and an incomplete buffer never shows as `complete`.
 */
export interface GridStatusInput {
  readonly kind: GridStatusKind;
  readonly message?: string;
}

export interface GridLabels {
  readonly gridName: string;
  readonly idleTitle: string;
  readonly idleDescription: string;
  readonly running: string;
  readonly emptyResult: string;
  readonly incomplete: string;
  readonly truncated: string;
  readonly overBudget: string;
  readonly failed: string;
  readonly cancelled: string;
  readonly cellValue: string;
  readonly close: string;
  readonly copy: string;
  readonly resizeHint: string;
}

export const DEFAULT_GRID_LABELS: GridLabels = {
  gridName: "Query results",
  idleTitle: "No results yet",
  idleDescription: "Run a query to see rows here.",
  running: "Running query",
  emptyResult: "The query returned no rows",
  incomplete: "Partial result: the stream ended early, rows below are not the whole answer",
  truncated: "Row limit reached: only the first rows are shown",
  overBudget: "Memory limit reached: only the rows that fit are shown, they are not the whole answer",
  failed: "Query failed: rows below, if any, are not the whole answer",
  cancelled: "Query cancelled: rows below, if any, are not the whole answer",
  cellValue: "Cell value",
  close: "Close",
  copy: "Copy",
  resizeHint: "Shift + Left or Right arrow resizes this column",
};

/** The label each notice reads. */
export const NOTICE_LABELS: Readonly<Record<GridNoticeKind, keyof GridLabels>> = {
  incomplete: "incomplete",
  truncated: "truncated",
  over_budget: "overBudget",
  failed: "failed",
  cancelled: "cancelled",
};
