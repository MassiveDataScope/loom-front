import type { TabularSource } from "../data/index.js";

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
    readonly columnName: string,
    readonly bins: readonly HistogramBin[],
    /** Rows with no number to count: null, not a number or not finite. */
    readonly excluded: number,
  ) {}

  /**
   * Counts the source as it is now. Answers `undefined` while it has no columns.
   *
   * @param binCount - How many intervals. Without it, Sturges' rule: one more than the base 2 logarithm of the number
   *   of values, rounded up. Values that are all one and the same make a single interval of width 1 around it.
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
    const values: number[] = [];
    let lowest = Number.POSITIVE_INFINITY;
    let highest = Number.NEGATIVE_INFINITY;
    for (let row = 0; row < rowCount; row += 1) {
      const value = source.numberAt(row, index);
      if (value === null) continue;
      values.push(value);
      if (value < lowest) lowest = value;
      if (value > highest) highest = value;
    }
    const excluded = rowCount - values.length;
    if (values.length === 0) return new HistogramBins(column, [], excluded);
    if (lowest === highest) {
      const only = { from: lowest - 0.5, to: lowest + 0.5, includesTo: true, count: values.length };
      return new HistogramBins(column, [only], excluded);
    }
    const size = binCount ?? Math.ceil(Math.log2(values.length)) + 1;
    const edges = Array.from({ length: size + 1 }, (_, edge) =>
      edge === size ? highest : lowest + ((highest - lowest) * edge) / size,
    );
    const counts = new Array<number>(size).fill(0);
    for (const value of values) {
      let bin = Math.min(size - 1, Math.floor(((value - lowest) / (highest - lowest)) * size));
      // The division may round across an edge; the edges themselves decide.
      if (value < edges[bin]!) bin -= 1;
      else if (bin < size - 1 && value >= edges[bin + 1]!) bin += 1;
      counts[bin]! += 1;
    }
    const bins = counts.map((count, bin) => ({
      from: edges[bin]!,
      to: edges[bin + 1]!,
      includesTo: bin === size - 1,
      count,
    }));
    return new HistogramBins(column, bins, excluded);
  }

  /** The bin that holds a value; the nearest one for a value outside them all. */
  binOf(value: number): number {
    const found = this.bins.findIndex((bin) => value < bin.to);
    return found < 0 ? this.bins.length - 1 : found;
  }
}
