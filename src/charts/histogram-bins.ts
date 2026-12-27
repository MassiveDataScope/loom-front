import type { TabularSource } from "../data/index.js";

export interface HistogramBin {
  readonly from: number;
  readonly to: number;
  /** Whether `to` itself belongs: only in the last bin. */
  readonly includesTo: boolean;
  readonly count: number;
}

/** Powers of ten that a double holds whole, with room for the multiples of a step. */
const MAX_EXPONENT = 300;

/** The edges between intervals, lowest first. */
class Edges {
  /**
   * Multiples of a step of 1, 2 or 5 times a power of ten, the step nearest to what a target number of intervals asks
   * for: from the first edge at or below `lowest` to the first at or above `highest`, which differ. Numbers too large
   * or too close together to hold such a step are split evenly instead.
   */
  static round(lowest: number, highest: number, target: number): number[] {
    // Divided before subtracting, so that the widest spread does not overflow.
    const rough = highest / target - lowest / target;
    let exponent = Math.floor(Math.log10(rough));
    if (!(Math.abs(exponent) < MAX_EXPONENT)) return Edges.even(lowest, highest, target);
    const ratio = rough / 10 ** exponent;
    // The nearest of 1, 2, 5 and 10 on a logarithmic scale.
    let digit = 1;
    if (ratio >= Math.sqrt(50)) exponent += 1;
    else if (ratio >= Math.sqrt(10)) digit = 5;
    else if (ratio >= Math.SQRT2) digit = 2;
    // A whole number multiplied or divided by a power of ten prints clean, which adding steps up would not.
    const edge = (multiple: number): number =>
      exponent < 0 ? (multiple * digit) / 10 ** -exponent : multiple * digit * 10 ** exponent;
    const step = edge(1);
    let first = Math.floor(lowest / step);
    let last = Math.ceil(highest / step);
    if (!Number.isSafeInteger(first * digit) || !Number.isSafeInteger(last * digit)) {
      return Edges.even(lowest, highest, target);
    }
    // The division may round to the wrong side of an edge, by one at most.
    if (edge(first) > lowest) first -= 1;
    else if (edge(first + 1) <= lowest) first += 1;
    if (edge(last) < highest) last += 1;
    else if (edge(last - 1) >= highest) last -= 1;
    return Array.from({ length: last - first + 1 }, (_, index) => edge(first + index));
  }

  /** `size` intervals of equal width, from the lowest value to the highest. */
  static even(lowest: number, highest: number, size: number): number[] {
    const spread = highest - lowest;
    const canMultiply = Number.isFinite(spread * size);
    return Array.from({ length: size + 1 }, (_, edge) => {
      if (edge === size) return highest;
      const share = edge / size;
      return canMultiply ? lowest + (spread * edge) / size : lowest * (1 - share) + highest * share;
    });
  }

  /** The interval that holds a value: the last one whose start is not above it. */
  static intervalOf(edges: readonly number[], value: number): number {
    let low = 0;
    let high = edges.length - 2;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (edges[middle]! <= value) low = middle;
      else high = middle - 1;
    }
    return low;
  }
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
    if (values.length === 0) return new HistogramBins(column, [], excluded);
    if (lowest === highest) {
      const only = { from: lowest - 0.5, to: lowest + 0.5, includesTo: true, count: values.length };
      return new HistogramBins(column, [only], excluded);
    }
    const edges =
      binCount === undefined
        ? Edges.round(lowest, highest, Math.ceil(Math.log2(values.length)) + 1)
        : Edges.even(lowest, highest, binCount);
    return new HistogramBins(column, HistogramBins.counted(edges, values), excluded);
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
