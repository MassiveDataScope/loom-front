import { ColumnTitles } from "../data/column-titles.js";
import type { TabularSource } from "../data/index.js";
import { Categories } from "./heat-grid.js";

export interface TimelineSpan {
  /** The row of the source that holds it. */
  readonly row: number;
  readonly lane: number;
  readonly start: number;
  /** `null` while it is still running. */
  readonly end: number | null;
  /** `undefined` for a row with a null state. */
  readonly state: string | undefined;
}

export interface TimelineColumns {
  readonly lane: string;
  readonly start: string;
  readonly end: string;
  readonly state: string;
}

const TIME_TYPE = /^(timestamp|date)/i;

/** The rows of a source as the spans of a timeline, leaving out those that cannot be placed. */
export class TimelineRows {
  readonly lanes = new Categories();
  readonly spans: TimelineSpan[] = [];
  /** Rows with no lane, no start or an end that is no instant. */
  excluded = 0;
  /** Rows that end before they start, and the first of them. */
  inverted = 0;
  firstInverted: number | undefined;

  private constructor(
    private readonly source: TabularSource,
    readonly names: TimelineColumns,
    private readonly indexes: Readonly<Record<keyof TimelineColumns, number>>,
    readonly isTime: boolean,
  ) {}

  /**
   * Reads the source as it is now. Answers `undefined` while it has no columns.
   *
   * @throws RangeError when a named column does not exist.
   */
  static read(source: TabularSource, names: TimelineColumns): TimelineRows | undefined {
    if (source.columns.length === 0) return undefined;
    const indexOf = (name: string) => {
      const index = source.columns.findIndex((column) => column.name === name);
      if (index < 0) throw new RangeError(`the source has no column "${name}"`);
      return index;
    };
    const indexes = {
      lane: indexOf(names.lane),
      start: indexOf(names.start),
      end: indexOf(names.end),
      state: indexOf(names.state),
    };
    const rows = new TimelineRows(source, names, indexes, TIME_TYPE.test(source.columns[indexes.start]!.type));
    const { rowCount } = source.getSnapshot();
    for (let row = 0; row < rowCount; row += 1) rows.place(row);
    return rows;
  }

  private place(row: number): void {
    const lane = this.source.cell(row, this.indexes.lane);
    const start = this.source.numberAt(row, this.indexes.start);
    const isRunning = this.source.cell(row, this.indexes.end).kind === "null";
    const end = isRunning ? null : this.source.numberAt(row, this.indexes.end);
    if (lane.kind === "null" || start === null || (!isRunning && end === null)) {
      this.excluded += 1;
    } else if (end !== null && end < start) {
      this.inverted += 1;
      this.firstInverted ??= row;
    } else {
      const state = this.source.cell(row, this.indexes.state);
      this.spans.push({
        row,
        lane: this.lanes.add(lane),
        start,
        end,
        state: state.kind === "null" ? undefined : state.fullText(),
      });
    }
  }

  /** The earliest start and the latest start or end of any span. */
  get extent(): readonly [number, number] {
    let first = Number.POSITIVE_INFINITY;
    let last = Number.NEGATIVE_INFINITY;
    for (const { start, end } of this.spans) {
      first = Math.min(first, start);
      last = Math.max(last, end ?? start);
    }
    return [first, last];
  }

  titleOf(column: keyof TimelineColumns): string {
    return new ColumnTitles(this.source.columns).titleAt(this.indexes[column]);
  }

  /** The start or the end of a span as the source shows it. */
  textOf(row: number, column: "start" | "end"): string {
    return this.source.cell(row, this.indexes[column]).text;
  }
}
