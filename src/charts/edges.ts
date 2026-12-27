/** Powers of ten that a double holds whole, with room for the multiples of a step. */
const MAX_EXPONENT = 300;

/** The edges between intervals, lowest first. */
export class Edges {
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
