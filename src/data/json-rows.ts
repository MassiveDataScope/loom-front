import { ApiError, Violation } from "../core/index.js";
import { DEFAULT_MAX_CELL_LENGTH, NULL_CELL, shortenedText, type CellValue } from "./cell-value.js";
import { JsonColumnReader, type JsonCell, type JsonColumn } from "./json-column.js";
import { LocaleFormats } from "./locale-formats.js";
import type { DataColumn } from "./tabular-source.js";

/** A row already checked: one cell per column, `null` where the value is null or missing. */
export type CheckedRow = readonly (JsonCell | null)[];

/**
 * Checks rows against the columns a product declares, and reads their cells as the tables show them. Shared by
 * `JsonTable` and `LiveTable`, so both accept and reject the same values with the same messages.
 */
export class JsonRows {
  readonly columns: readonly DataColumn[];
  private readonly readers: readonly JsonColumnReader[];
  private readonly formats: LocaleFormats | undefined;

  /** @throws RangeError when `locale` or `timeZone` is not valid. */
  constructor({
    columns,
    locale,
    timeZone,
  }: {
    readonly columns: readonly JsonColumn[];
    readonly locale?: string;
    readonly timeZone?: string;
  }) {
    this.readers = columns.map((column) => new JsonColumnReader(column));
    this.columns = columns.map(({ name, label, type, isNullable = true }) => ({ name, label, type, isNullable }));
    this.formats = LocaleFormats.from(locale, timeZone);
  }

  /**
   * Checks a batch whole. `firstPosition` is the position of its first row in the whole result, for the messages.
   *
   * @throws ApiError `invalid_row`, whose violation names the row and the column, never the value.
   */
  checkBatch(rows: readonly unknown[], firstPosition: number): CheckedRow[] {
    return rows.map((row, index) => this.check(row, firstPosition + index));
  }

  /** The number a cell sits at on an axis, or `null`. @throws RangeError when the column is out of range. */
  numberIn(cells: CheckedRow, column: number): number | null {
    return this.cellIn(cells, column)?.number ?? null;
  }

  /** What a cell reads as. @throws RangeError when the column is out of range. */
  textIn(cells: CheckedRow, column: number): CellValue {
    const cell = this.cellIn(cells, column);
    const reader = this.readers[column];
    if (!cell || !reader) return NULL_CELL;
    const shown = reader.shownText(cell, this.formats);
    return { kind: reader.kind, ...shortenedText(shown, DEFAULT_MAX_CELL_LENGTH), fullText: () => cell.text };
  }

  private cellIn(cells: CheckedRow, column: number): JsonCell | null {
    const cell = cells[column];
    if (cell === undefined) throw new RangeError(`column ${column} is out of range`);
    return cell;
  }

  private check(row: unknown, position: number): CheckedRow {
    if (typeof row !== "object" || row === null) throw this.rejection(`rows[${position}]`, "must be an object");
    return this.readers.map((reader) => {
      const value: unknown = Object.hasOwn(row, reader.name)
        ? (row as Record<string, unknown>)[reader.name]
        : undefined;
      const field = `rows[${position}].${reader.name}`;
      if (value === null || value === undefined) {
        if (!reader.isNullable) throw this.rejection(field, "must not be null");
        return null;
      }
      const cell = reader.read(value);
      if (!cell) throw this.rejection(field, reader.expected);
      return cell;
    });
  }

  private rejection(field: string, expected: string): ApiError {
    return new ApiError({
      status: 0,
      code: "invalid_row",
      message: `A row does not fit its columns: ${field} ${expected}`,
      violations: [new Violation(field, expected)],
      isRetryable: false,
    });
  }
}
