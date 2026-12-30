import { ColumnTitles } from "../data/column-titles.js";
import type { TabularSource } from "../data/index.js";
import type { SpanWindow } from "./chart-span.js";
import type { SeriesPoint } from "./point-reduction.js";

const TIME_TYPE = /^(timestamp|date)/i;

/** A span of values on an axis, lowest first. */
export type Span = readonly [number, number];

/**
 * The rows of a source as the points of a chart: ordered by x, leaving out those with no x. A position is a row's
 * place in that order.
 */
export class SeriesData {
  /** Built when a row is first asked for. */
  private positions: Map<number, number> | undefined;

  private constructor(
    private readonly source: TabularSource,
    readonly xTitle: string,
    readonly xIndex: number,
    readonly isTime: boolean,
    private readonly seriesIndexes: readonly number[],
    private readonly rows: readonly number[],
    private readonly xs: readonly number[],
    /** The numbers of each series by position, copied so that they outlast the rows of the source. */
    private readonly values: readonly (readonly (number | null)[])[],
    /** Rows a span left out of these positions. */
    private readonly hidden?: ReadonlySet<number>,
  ) {}

  /**
   * Reads the source as it is now. Answers `undefined` while it has no columns.
   *
   * @throws RangeError when `x` or a series names a column the source does not have.
   */
  static read(source: TabularSource, x: string, series: readonly string[]): SeriesData | undefined {
    if (source.columns.length === 0) return undefined;
    const xIndex = SeriesData.indexOf(source, x);
    const rows: number[] = [];
    const xs: number[] = [];
    let isOrdered = true;
    const { rowCount } = source.getSnapshot();
    for (let row = 0; row < rowCount; row += 1) {
      const value = source.numberAt(row, xIndex);
      if (value === null) continue;
      if (value < (xs.at(-1) ?? value)) isOrdered = false;
      rows.push(row);
      xs.push(value);
    }
    const isTime = TIME_TYPE.test(source.columns[xIndex]!.type);
    if (isOrdered) return SeriesData.of(source, xIndex, isTime, series, rows, xs);
    const order = xs.map((_, position) => position).sort((one, other) => xs[one]! - xs[other]!);
    return SeriesData.of(
      source,
      xIndex,
      isTime,
      series,
      order.map((position) => rows[position]!),
      order.map((position) => xs[position]!),
    );
  }

  /**
   * Reads every row in the order of the source, with its place as x: for a chart whose x is a category.
   *
   * @throws RangeError when `category` or a series names a column the source does not have.
   */
  static readRows(source: TabularSource, category: string, series: readonly string[]): SeriesData | undefined {
    if (source.columns.length === 0) return undefined;
    const rows = Array.from({ length: source.getSnapshot().rowCount }, (_, row) => row);
    return SeriesData.of(source, SeriesData.indexOf(source, category), false, series, rows, rows);
  }

  private static indexOf(source: TabularSource, name: string): number {
    const index = source.columns.findIndex((column) => column.name === name);
    if (index < 0) throw new RangeError(`the source has no column "${name}"`);
    return index;
  }

  private static of(
    source: TabularSource,
    xIndex: number,
    isTime: boolean,
    series: readonly string[],
    rows: readonly number[],
    xs: readonly number[],
  ): SeriesData {
    const seriesIndexes = series.map((name) => SeriesData.indexOf(source, name));
    return new SeriesData(
      source,
      new ColumnTitles(source.columns).titleAt(xIndex),
      xIndex,
      isTime,
      seriesIndexes,
      rows,
      xs,
      seriesIndexes.map((column) => rows.map((row) => source.numberAt(row, column))),
    );
  }

  /** The same data with only the positions whose x a span holds. */
  within(span: SpanWindow): SeriesData {
    const held = this.xs.flatMap((x, position) => (span.holds(x) ? [position] : []));
    const only = <Value>(values: readonly Value[]) => held.map((position) => values[position]!);
    return new SeriesData(
      this.source,
      this.xTitle,
      this.xIndex,
      this.isTime,
      this.seriesIndexes,
      only(this.rows),
      only(this.xs),
      this.values.map(only),
      new Set(this.rows.filter((_, position) => !span.holds(this.xs[position]!))),
    );
  }

  /** Whether the source holds the row but a span leaves it out of the positions. */
  hides(row: number): boolean {
    return this.hidden?.has(row) === true;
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
    this.positions ??= new Map(this.rows.map((held, position) => [held, position]));
    return this.positions.get(row) ?? -1;
  }

  xAt(position: number): number {
    return this.xs[position]!;
  }

  valueAt(series: number, position: number): number | null {
    return this.values[series]?.[position] ?? null;
  }

  /** The x of a position as the source shows it. */
  xText(position: number): string {
    return this.source.cell(this.rowAt(position), this.xIndex).text;
  }

  /** A series' value at a position, as the source shows it. */
  valueText(series: number, position: number): string {
    return this.source.cell(this.rowAt(position), this.seriesIndexes[series]!).text;
  }

  /** The numbers of a series, by position. */
  valuesOf(series: number): readonly (number | null)[] {
    return this.values[series] ?? [];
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

  /**
   * From the lowest to the highest value of any series, or of what is given as `drawn` instead, or of `included`,
   * widened when they are one and the same.
   */
  valueSpan(included: readonly number[], drawn: readonly (readonly (number | null)[])[] = this.values): Span {
    let lowest = Math.min(Number.POSITIVE_INFINITY, ...included);
    let highest = Math.max(Number.NEGATIVE_INFINITY, ...included);
    for (const values of drawn) {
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
