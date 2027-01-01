import type { ApiError } from "../core/index.js";
import type { CellValue } from "./cell-value.js";

/** How far a result has got: not started, arriving, or ended whole, cut short, out of room or broken. */
export const TABULAR_COMPLETENESS = ["idle", "open", "complete", "incomplete", "over_budget", "failed"] as const;
export type TabularCompleteness = (typeof TABULAR_COMPLETENESS)[number];

/** How a result ended, as whoever feeds the source tells it. */
export type TabularCloseReason = Extract<TabularCompleteness, "complete" | "incomplete">;

export interface DataColumn {
  readonly name: string;
  /** What to show instead of the name. Files and keys keep the name. */
  readonly label?: string | undefined;
  /** The type as its format spells it: `int64` in JSON, `Int64` in Arrow. */
  readonly type: string;
  readonly isNullable: boolean;
}

/**
 * What a person reads at the head of a column of a result: its label, or its name where it has none.
 *
 * @returns An empty text when there is no such column.
 */
export function titleOf(column: DataColumn | undefined): string {
  return column ? (column.label ?? column.name) : "";
}

export interface TabularSnapshot {
  /** Grows with every change. */
  readonly revision: number;
  readonly rowCount: number;
  /** How many rows have already left from the front since the result opened; 0 when absent. */
  readonly firstRow?: number;
  readonly completeness: TabularCompleteness;
  /** Why it ended as `failed`, when the source knows. */
  readonly error?: ApiError;
}

/**
 * Rows with typed columns, whatever format they arrived in. The grid and the charts read only this.
 *
 * `subscribe` and `getSnapshot` work detached from their object, as `useSyncExternalStore` takes them. The rows that
 * arrived stay readable however the result ended, until another one opens.
 */
export interface TabularSource {
  /** Empty before the first result. The same reference while a result lasts, and another one when the next opens. */
  readonly columns: readonly DataColumn[];
  /** Calls `listener` after every change, until the returned function is called. */
  subscribe(listener: () => void): () => void;
  /** Same reference until something observable changes. */
  getSnapshot(): TabularSnapshot;
  /**
   * Where a value falls on an axis: the nearest number, or milliseconds since the epoch for a date or an instant.
   * `null` for a null, for a value that is not finite and for a type with no position. Its exact value is `cell`'s.
   *
   * @throws RangeError when the row or the column is out of range.
   */
  numberAt(row: number, column: number): number | null;
  /**
   * What a value reads as: its text and, on demand, its exact text.
   *
   * @throws RangeError when the row or the column is out of range.
   */
  cell(row: number, column: number): CellValue;
}
