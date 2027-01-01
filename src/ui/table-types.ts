import type { ReactNode } from "react";
import type { ColumnAlignment } from "./column.js";

export interface DataTableColumn<Row> {
  readonly key: string;
  /** A drawn header carries its own accessible text. */
  readonly header: ReactNode;
  readonly cell: (row: Row) => ReactNode;
  readonly alignment?: ColumnAlignment;
  /** Draws the cell as the row's header. */
  readonly isRowHeader?: boolean;
  /** Puts a sort button in the header, when the table has `onSort`. */
  readonly isSortable?: boolean;
  /** Put on the header and on every cell: to give a width, or to hide the column on a narrow screen. */
  readonly className?: string;
}

export interface DataTableGroup<Row> {
  readonly key: string;
  readonly heading: ReactNode;
  readonly rows: readonly Row[];
}

export const SORT_DIRECTIONS = ["ascending", "descending"] as const;

export interface TableSort {
  /** The `key` of the sorted column. */
  readonly column: string;
  readonly direction: (typeof SORT_DIRECTIONS)[number];
}

export const SELECTION_SOURCES = ["pointer", "keyboard"] as const;
/** What chose a row: a host may replace its history entry for the keyboard and add one for the pointer. */
export type SelectionSource = (typeof SELECTION_SOURCES)[number];

export interface TableSorting {
  readonly current: TableSort | null;
  /** Asks for another order: the rows stay as they are until the host gives others. */
  onSort(sort: TableSort): void;
}

export interface TableSelection<Row> {
  readonly selectedKey: string | null;
  onSelect(row: Row, by: SelectionSource): void;
  /** Enter and a double click on a row. */
  onOpen?(row: Row): void;
}

export interface TableChecksLabels {
  /** The accessible name of the header's checkbox. */
  readonly all: string;
}

export const DEFAULT_TABLE_CHECKS_LABELS: TableChecksLabels = {
  all: "Select all rows on this page",
};

/** The rows the host has checked, to act on several at once: apart from the selection, which is one row. */
export interface TableChecks<Row> {
  /** Keys of rows that are not on this page, or cannot be checked, are kept as they are. */
  readonly keys: ReadonlySet<string>;
  /** Always a new set. */
  onChange(keys: ReadonlySet<string>): void;
  /** The accessible name of a row's checkbox. */
  readonly rowLabel: (row: Row) => string;
  readonly isDisabled?: ((row: Row) => boolean) | undefined;
  readonly labels?: Partial<TableChecksLabels> | undefined;
}
