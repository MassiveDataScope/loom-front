import { ColumnTitles } from "../data/column-titles.js";
import type { TabularSource } from "../data/index.js";
import { Edges } from "./edges.js";

export interface HistogramBin {
  readonly from: number;
  readonly to: number;
  /** Whether `to` itself belongs: only in the last bin. */
  readonly includesTo: boolean;
  readonly count: number;
}

/** The values of a column counted into intervals of equal width. */
export class HistogramBins {
  private constructor(
    readonly columnTitle: string,
    readonly bins: readonly HistogramBin[],
    /** Rows with no number to count: null, not a number or not finite. */
    readonly excluded: number,
  ) {}

  /**
   * Counts the source as it is now. Answers `undefined` while it has no columns.
   *
   * @param binCount - How many intervals of equal width from the lowest value to the highest. Without it, the edges are
   *   round numbers that cover the values, in about as many intervals as Sturges' rule gives: one more than the base 2
   *   logarithm of the number of values, rounded up. Either way, values that are all one and the same make a single
   *   interval of width 1 around it.
   * @throws RangeError when the column does not exist or `binCount` is not a positive whole number.
   */
  static read(source: TabularSource, column: string, binCount?: number): HistogramBins | undefined {
    const { columns } = source;
    if (columns.length === 0) return undefined;
    const index = columns.findIndex(({ name }) => name === column);
    if (index < 0) throw new RangeError(`the source has no column "${column}"`);
    if (binCount !== undefined && !(Number.isInteger(binCount) && binCount > 0)) {
      throw new RangeError("binCount must be a positive whole number");
    }
    const { rowCount } = source.getSnapshot();
    const { values, lowest, highest } = HistogramBins.numbersOf(source, index);
    const excluded = rowCount - values.length;
    const title = new ColumnTitles(columns).titleAt(index);
    if (values.length === 0) return new HistogramBins(title, [], excluded);
    if (lowest === highest) {
      const only = { from: lowest - 0.5, to: lowest + 0.5, includesTo: true, count: values.length };
      return new HistogramBins(title, [only], excluded);
    }
    const edges =
      binCount === undefined
        ? Edges.round(lowest, highest, Math.ceil(Math.log2(values.length)) + 1)
        : Edges.even(lowest, highest, binCount);
    return new HistogramBins(title, HistogramBins.counted(edges, values), excluded);
  }

  /** The numbers of a column, with the lowest and the highest of them. */
  private static numbersOf(source: TabularSource, column: number) {
    const { rowCount } = source.getSnapshot();
    const values: number[] = [];
    let lowest = Number.POSITIVE_INFINITY;
    let highest = Number.NEGATIVE_INFINITY;
    for (let row = 0; row < rowCount; row += 1) {
      const value = source.numberAt(row, column);
      if (value === null) continue;
      values.push(value);
      if (value < lowest) lowest = value;
      if (value > highest) highest = value;
    }
    return { values, lowest, highest };
  }

  private static counted(edges: readonly number[], values: readonly number[]): HistogramBin[] {
    const size = edges.length - 1;
    const counts = new Array<number>(size).fill(0);
    for (const value of values) counts[Edges.intervalOf(edges, value)]! += 1;
    return counts.map((count, bin) => ({
      from: edges[bin]!,
      to: edges[bin + 1]!,
      includesTo: bin === size - 1,
      count,
    }));
  }

  /** The bin that holds a value; the nearest one for a value outside them all. */
  binOf(value: number): number {
    const found = this.bins.findIndex((bin) => value < bin.to);
    return found < 0 ? this.bins.length - 1 : found;
  }
}
