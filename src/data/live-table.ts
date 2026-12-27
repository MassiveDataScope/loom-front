import { ApiError } from "../core/index.js";
import type { CellValue } from "./cell-value.js";
import type { JsonColumn } from "./json-column.js";
import { JsonRows, type CheckedRow } from "./json-rows.js";
import type { JsonRow } from "./json-table.js";
import type {
  DataColumn,
  TabularCloseReason,
  TabularCompleteness,
  TabularSnapshot,
  TabularSource,
} from "./tabular-source.js";

/** Runs `callback` before the next repaint and answers the function that cancels it. */
export type FrameSchedule = (callback: () => void) => () => void;

/** How many of the most recent rows a live table keeps when no limit is given. */
export const DEFAULT_MAX_LIVE_ROWS = 10_000;

const FRAME_MS = 16;
const NO_COLUMNS: readonly DataColumn[] = [];

export interface LiveTableOptions {
  /** Declared, never guessed from the rows. */
  readonly columns: readonly JsonColumn[];
  /** How many of the most recent rows to keep; older ones leave the front. Defaults to `DEFAULT_MAX_LIVE_ROWS`. */
  readonly maxRows?: number;
  /** BCP 47 tag. Without it, every cell shows its exact text. */
  readonly locale?: string;
  /** IANA zone for timestamps; UTC when omitted. Only used with `locale`. */
  readonly timeZone?: string;
  /** When the next snapshot is published. Defaults to the next repaint, or 16 ms later where there is none. */
  readonly schedule?: FrameSchedule;
}

/**
 * A result whose JSON rows keep arriving, holding only the most recent `maxRows`.
 *
 * Appended rows wait for the next frame, so a burst of batches costs one snapshot and one notification. Readers see
 * the rows of the last published snapshot until then. `open`, `close`, `fail` and `reset` publish at once. A rejected
 * batch leaves the table open with the rows it had.
 */
export class LiveTable implements TabularSource {
  private readonly jsonRows: JsonRows;
  private readonly maxRows: number;
  private readonly schedule: FrameSchedule;
  private readonly listeners = new Set<() => void>();
  /** The rows the published snapshot shows. */
  private rows: CheckedRow[] = [];
  /** Accepted rows the next frame shows. Trimmed as they grow, so a hidden tab cannot grow it without limit. */
  private pending: CheckedRow[] = [];
  private resultColumns: readonly DataColumn[] = NO_COLUMNS;
  /** Every row accepted since open, including those that have already left the front. */
  private accepted = 0;
  private frame: { cancel(): void } | undefined;
  private snapshot: TabularSnapshot = { revision: 0, rowCount: 0, firstRow: 0, completeness: "idle" };

  /** @throws RangeError when `maxRows` is not a safe integer of at least 1, or `locale` or `timeZone` is not valid. */
  constructor({
    columns,
    maxRows = DEFAULT_MAX_LIVE_ROWS,
    locale,
    timeZone,
    schedule = LiveTable.nextFrame,
  }: LiveTableOptions) {
    if (!Number.isSafeInteger(maxRows) || maxRows < 1) {
      throw new RangeError(`maxRows must be a safe integer of at least 1, got ${maxRows}`);
    }
    this.jsonRows = new JsonRows({ columns, locale, timeZone });
    this.maxRows = maxRows;
    this.schedule = schedule;
    this.subscribe = this.subscribe.bind(this);
    this.getSnapshot = this.getSnapshot.bind(this);
  }

  get columns(): readonly DataColumn[] {
    return this.resultColumns;
  }

  /** Starts a new result, discarding the rows and the frame of the previous one. */
  open(): void {
    this.discard();
    this.resultColumns = [...this.jsonRows.columns];
    this.publish("open");
  }

  /**
   * Adds a batch, whole or not at all, and schedules the frame that shows it. Ignored when not open.
   *
   * @throws ApiError `invalid_row`, whose violation names the row (counted from 0 over every row since open) and the
   * column, never the value. The table stays open with its rows.
   */
  append(rows: readonly JsonRow[]): void {
    if (!this.isOpen || rows.length === 0) return;
    let checked: CheckedRow[];
    try {
      checked = this.jsonRows.checkBatch(rows, this.accepted);
    } catch (error) {
      throw ApiError.from(error, "invalid_row");
    }
    this.accepted += checked.length;
    for (const row of checked) this.pending.push(row);
    // Trimmed only once it has doubled, so each row costs amortised constant time rather than a copy of maxRows.
    if (this.pending.length > 2 * this.maxRows) this.pending = this.pending.slice(-this.maxRows);
    this.requestFrame();
  }

  /** Ends the result, showing the rows still pending. */
  close(reason: TabularCloseReason): void {
    this.settle(reason);
  }

  /** Ends the result with a failure, showing the rows still pending. */
  fail(error: ApiError): void {
    this.settle("failed", error);
  }

  /** Discards the current result, so rows of a previous request never sit under a new one. */
  reset(): void {
    if (this.snapshot.completeness === "idle") return;
    this.discard();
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
    return this.jsonRows.numberIn(this.rowAt(row), column);
  }

  cell(row: number, column: number): CellValue {
    return this.jsonRows.textIn(this.rowAt(row), column);
  }

  /** The default frame: the next repaint, or 16 ms later where the page has none. */
  private static nextFrame(callback: () => void): () => void {
    if (typeof requestAnimationFrame === "function" && typeof cancelAnimationFrame === "function") {
      const id = requestAnimationFrame(callback);
      return () => cancelAnimationFrame(id);
    }
    const id = setTimeout(callback, FRAME_MS);
    return () => clearTimeout(id);
  }

  private get isOpen(): boolean {
    return this.snapshot.completeness === "open";
  }

  private rowAt(row: number): CheckedRow {
    const cells = this.rows[row];
    if (!cells) throw new RangeError(`row ${row} is out of range`);
    return cells;
  }

  private requestFrame(): void {
    if (this.frame) return;
    const frame = { cancel: () => {} };
    this.frame = frame;
    // A schedule may run the callback before it returns, so the frame is set before the schedule is called.
    frame.cancel = this.schedule(() => {
      if (this.frame !== frame) return;
      this.frame = undefined;
      this.applyPending();
      this.publish("open");
    });
  }

  private cancelFrame(): void {
    this.frame?.cancel();
    this.frame = undefined;
  }

  /** Ends the result at once, with the pending rows shown. */
  private settle(completeness: TabularCloseReason | "failed", error?: ApiError): void {
    if (!this.isOpen) return;
    this.cancelFrame();
    this.applyPending();
    this.publish(completeness, error);
  }

  private discard(): void {
    this.cancelFrame();
    this.rows = [];
    this.pending = [];
    this.accepted = 0;
  }

  private applyPending(): void {
    this.rows = this.rows.concat(this.pending).slice(-this.maxRows);
    this.pending = [];
  }

  private publish(completeness: TabularCompleteness, error?: ApiError): void {
    this.snapshot = {
      revision: this.snapshot.revision + 1,
      rowCount: this.rows.length,
      firstRow: this.accepted - this.rows.length,
      completeness,
      ...(error && { error }),
    };
    for (const listener of [...this.listeners]) listener();
  }
}
