import type { TabularSource } from "../data/index.js";
import type { SeriesPoint } from "./point-reduction.js";

const TIME_TYPE = /^(timestamp|date)/i;

/** A span of values on an axis, lowest first. */
export type Span = readonly [number, number];

/**
 * The rows of a source as the points of a chart: ordered by x, leaving out those with no x. A position is a row's
 * place in that order.
 */
export class SeriesData {
  private constructor(
    private readonly source: TabularSource,
    readonly xName: string,
    readonly xIndex: number,
    readonly isTime: boolean,
    private readonly seriesIndexes: readonly number[],
    private readonly rows: readonly number[],
    private readonly xs: readonly number[],
    /** The numbers of each series by position, copied so that they outlast the rows of the source. */
    private readonly values: readonly (readonly (number | null)[])[],
  ) {}

  /**
   * Reads the source as it is now. Answers `undefined` while it has no columns.
   *
   * @throws RangeError when `x` or a series names a column the source does not have.
   */
  static read(source: TabularSource, x: string, series: readonly string[]): SeriesData | undefined {
    const { columns } = source;
    if (columns.length === 0) return undefined;
    const indexOf = (name: string): number => {
      const index = columns.findIndex((column) => column.name === name);
      if (index < 0) throw new RangeError(`the source has no column "${name}"`);
      return index;
    };
    const xIndex = indexOf(x);
    const rows: number[] = [];
    const values: number[] = [];
    let isOrdered = true;
    const { rowCount } = source.getSnapshot();
    for (let row = 0; row < rowCount; row += 1) {
      const value = source.numberAt(row, xIndex);
      if (value === null) continue;
      if (value < (values.at(-1) ?? value)) isOrdered = false;
      rows.push(row);
      values.push(value);
    }
    const order = values.map((_, position) => position);
    if (!isOrdered) order.sort((one, other) => values[one]! - values[other]!);
    const orderedRows = order.map((position) => rows[position]!);
    const seriesIndexes = series.map(indexOf);
    return new SeriesData(
      source,
      x,
      xIndex,
      TIME_TYPE.test(columns[xIndex]!.type),
      seriesIndexes,
      orderedRows,
      order.map((position) => values[position]!),
      seriesIndexes.map((column) => orderedRows.map((row) => source.numberAt(row, column))),
    );
  }

  get count(): number {
    return this.rows.length;
  }

  get xSpan(): Span {
    return [this.xs[0] ?? 0, this.xs.at(-1) ?? 0];
  }

  /** Whether there is at least one value to draw. */
  get hasValues(): boolean {
    return this.values.some((values) => values.some((value) => value !== null));
  }

  rowAt(position: number): number {
    return this.rows[position]!;
  }

  /** @returns -1 for a row that has no position. */
  positionOfRow(row: number): number {
    return this.rows.indexOf(row);
  }

  xAt(position: number): number {
    return this.xs[position]!;
  }

  valueAt(series: number, position: number): number | null {
    return this.values[series]?.[position] ?? null;
  }

  /** The exact text of the x of a position. */
  xText(position: number): string {
    return this.source.cell(this.rowAt(position), this.xIndex).fullText();
  }

  /** The exact text of a series' value at a position. */
  valueText(series: number, position: number): string {
    return this.source.cell(this.rowAt(position), this.seriesIndexes[series]!).fullText();
  }

  pointsOf(series: number): SeriesPoint[] {
    return this.rows.map((row, position) => ({ row, x: this.xs[position]!, y: this.valueAt(series, position) }));
  }

  /** The position whose x is nearest to `x`; the earlier of two equally near. */
  nearest(x: number): number {
    let low = 0;
    let high = this.xs.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.xs[middle]! < x) low = middle + 1;
      else high = middle;
    }
    const before = this.xs[low - 1];
    return before !== undefined && x - before <= this.xs[low]! - x ? low - 1 : low;
  }

  /** From the lowest to the highest value of any series or of `included`, widened when they are one and the same. */
  valueSpan(included: readonly number[]): Span {
    let lowest = Math.min(Number.POSITIVE_INFINITY, ...included);
    let highest = Math.max(Number.NEGATIVE_INFINITY, ...included);
    for (const values of this.values) {
      for (const value of values) {
        if (value === null) continue;
        if (value < lowest) lowest = value;
        if (value > highest) highest = value;
      }
    }
    if (lowest > highest) return [0, 1];
    return lowest === highest ? [lowest - 1, highest + 1] : [lowest, highest];
  }
}
