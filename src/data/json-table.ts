import { ApiError, Violation } from "../core/index.js";
import { DEFAULT_MAX_CELL_LENGTH, NULL_CELL, shortenedText, type CellValue } from "./cell-value.js";
import { JsonColumnReader, type JsonCell, type JsonColumn } from "./json-column.js";
import { LocaleFormats } from "./locale-formats.js";
import type {
  DataColumn,
  TabularCloseReason,
  TabularCompleteness,
  TabularSnapshot,
  TabularSource,
} from "./tabular-source.js";

/** One row as it came from `JSON.parse`: its values by column name. Keys no column declares are ignored. */
export type JsonRow = Readonly<Record<string, unknown>>;

export interface JsonTableOptions {
  /** Declared, never guessed from the rows. */
  readonly columns: readonly JsonColumn[];
  /** BCP 47 tag. Without it, every cell shows its exact text. */
  readonly locale?: string;
  /** IANA zone for timestamps; UTC when omitted. Only used with `locale`. */
  readonly timeZone?: string;
}

type CheckedRow = readonly (JsonCell | null)[];

const NO_COLUMNS: readonly DataColumn[] = [];

/**
 * Holds the rows of one JSON result at a time, checked against the columns the product declares.
 *
 * Rows go in between `open` and the end of the result (`close`, `fail` or a rejected batch); any that arrive later
 * are ignored. A table cannot tell which request its rows come from: once a newer request has opened a result, whoever
 * feeds it has to drop the answer of an older one.
 */
export class JsonTable implements TabularSource {
  private readonly readers: readonly JsonColumnReader[];
  private readonly describedColumns: readonly DataColumn[];
  private readonly formats: LocaleFormats | undefined;
  private readonly listeners = new Set<() => void>();
  private rows: CheckedRow[] = [];
  private resultColumns: readonly DataColumn[] = NO_COLUMNS;
  private snapshot: TabularSnapshot = { revision: 0, rowCount: 0, completeness: "idle" };

  /** @throws RangeError when `locale` or `timeZone` is not valid. */
  constructor({ columns, locale, timeZone }: JsonTableOptions) {
    this.readers = columns.map((column) => new JsonColumnReader(column));
    this.describedColumns = columns.map(({ name, type, isNullable = true }) => ({ name, type, isNullable }));
    this.formats = LocaleFormats.from(locale, timeZone);
    this.subscribe = this.subscribe.bind(this);
    this.getSnapshot = this.getSnapshot.bind(this);
  }

  get columns(): readonly DataColumn[] {
    return this.resultColumns;
  }

  /** Starts a new result, discarding the rows of the previous one. */
  open(): void {
    this.rows = [];
    this.resultColumns = [...this.describedColumns];
    this.publish("open");
  }

  /**
   * Adds a batch, whole or not at all. One value that does not fit its column ends the result as `failed`, with the
   * rows it already had.
   *
   * @throws ApiError `invalid_row`, whose violation names the row (counted from 0 in the whole result) and the
   * column, never the value.
   */
  append(rows: readonly JsonRow[]): void {
    if (!this.isOpen) return;
    let checked: CheckedRow[];
    try {
      checked = rows.map((row, index) => this.checkedRow(row, this.rows.length + index));
    } catch (error) {
      this.fail(ApiError.from(error, "invalid_row"));
      throw error;
    }
    for (const row of checked) this.rows.push(row);
    this.publish("open");
  }

  close(reason: TabularCloseReason): void {
    if (this.isOpen) this.publish(reason);
  }

  /** Ends the result with a failure, keeping the rows that arrived. */
  fail(error: ApiError): void {
    if (this.isOpen) this.publish("failed", error);
  }

  /** Discards the current result, so rows of a previous request never sit under a new one. */
  reset(): void {
    if (this.snapshot.completeness === "idle") return;
    this.rows = [];
    this.resultColumns = NO_COLUMNS;
    this.publish("idle");
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): TabularSnapshot {
    return this.snapshot;
  }

  numberAt(row: number, column: number): number | null {
    return this.checkedCell(row, column)?.number ?? null;
  }

  cell(row: number, column: number): CellValue {
    const cell = this.checkedCell(row, column);
    const reader = this.readers[column];
    if (!cell || !reader) return NULL_CELL;
    const shown = reader.shownText(cell, this.formats);
    return { kind: reader.kind, ...shortenedText(shown, DEFAULT_MAX_CELL_LENGTH), fullText: () => cell.text };
  }

  private get isOpen(): boolean {
    return this.snapshot.completeness === "open";
  }

  private checkedCell(row: number, column: number): JsonCell | null {
    const cells = this.rows[row];
    if (!cells) throw new RangeError(`row ${row} is out of range`);
    const cell = cells[column];
    if (cell === undefined) throw new RangeError(`column ${column} is out of range`);
    return cell;
  }

  private checkedRow(row: unknown, position: number): CheckedRow {
    if (typeof row !== "object" || row === null) throw this.rejection(`rows[${position}]`, "must be an object");
    return this.readers.map((reader) => {
      const value: unknown = Object.hasOwn(row, reader.name) ? (row as JsonRow)[reader.name] : undefined;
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

  private publish(completeness: TabularCompleteness, error?: ApiError): void {
    const revision = this.snapshot.revision + 1;
    this.snapshot = { revision, rowCount: this.rows.length, completeness, ...(error && { error }) };
    for (const listener of [...this.listeners]) listener();
  }
}
