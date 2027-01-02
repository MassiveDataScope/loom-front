import { DEFAULT_COPY_LABELS } from "../ui/copy-labels.js";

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
  readonly copied: string;
  readonly copyFailed: string;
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
  copied: DEFAULT_COPY_LABELS.copied,
  copyFailed: DEFAULT_COPY_LABELS.failed,
  resizeHint: "Shift + Left or Right arrow resizes this column",
};
