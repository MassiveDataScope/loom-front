import type { DataColumn } from "./tabular-source.js";

/** What a person reads at the head of each column of a result: its label, or its name where it has none. */
export class ColumnTitles {
  constructor(private readonly columns: readonly DataColumn[]) {}

  /** An empty text when the column is out of range. */
  titleAt(index: number): string {
    const column = this.columns[index];
    return column ? (column.label ?? column.name) : "";
  }
}
