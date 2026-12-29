import { useMemo } from "react";

/** A stretch of x, in the values of the axis: numbers, or milliseconds for dates and timestamps. */
export interface ChartSpan {
  readonly from: number;
  readonly to: number;
}

/** What a chart over a continuous x takes to show a stretch of it. */
export interface SpanProps {
  /**
   * The stretch of x to draw; `null` or absent for all of it. Points are reduced within it, lines are cut at its edges,
   * the keys walk its points and y stays as for all the rows. The table still lists every row.
   *
   * @throws RangeError, while rendering, unless `from` and `to` are finite and `from` is below `to`.
   */
  readonly span?: ChartSpan | null;
  /**
   * Told of the stretch a person asks for, by dragging or with the keyboard, and of `null` to show everything. Without
   * it nothing changes the span.
   */
  readonly onSpanChange?: (span: ChartSpan | null) => void;
}

/** A point of a line or a band, with the heights named by `Key`. */
type CutPoint<Key extends string> = { readonly row: number; readonly x: number } & Readonly<Record<Key, number | null>>;

/** The span a chart draws: which x it holds and where it cuts what crosses its edges. */
export class SpanWindow implements ChartSpan {
  private constructor(
    readonly from: number,
    readonly to: number,
  ) {}

  /** @throws RangeError unless both ends are finite and `from` is below `to`. */
  static of(from: number, to: number): SpanWindow {
    if (Number.isFinite(from) && Number.isFinite(to) && from < to) return new SpanWindow(from, to);
    throw new RangeError(`a span needs two finite ends, "from" below "to": got ${from} and ${to}`);
  }

  get domain(): readonly [number, number] {
    return [this.from, this.to];
  }

  holds(x: number): boolean {
    return x >= this.from && x <= this.to;
  }

  /**
   * What a span shows of a line or a band: the points it holds and, at each edge that two of them are on either side
   * of, where the straight line between them crosses it. A gap crosses nothing.
   *
   * @param points - In order of x.
   * @param heights - The heights a point has: `y` of a line, `low` and `high` of a band.
   */
  cut<Key extends string, Point extends CutPoint<Key>>(points: readonly Point[], heights: readonly Key[]): Point[] {
    const crossing = (x: number, row: number, next: number): Point[] => {
      const [before, after] = [points[next - 1], points[next]];
      if (!before || !after || before.x === x || after.x === x) return [];
      if (heights.some((key) => before[key] === null || after[key] === null)) return [];
      const ratio = (x - before.x) / (after.x - before.x);
      const at = heights.map((key) => [key, before[key]! + (after[key]! - before[key]!) * ratio]);
      return [{ ...before, ...Object.fromEntries(at), row, x }];
    };
    const beyond = (isBeyond: (x: number) => boolean) => {
      const found = points.findIndex(({ x }) => isBeyond(x));
      return found < 0 ? points.length : found;
    };
    return [
      // An edge takes a row of no source, one for each.
      ...crossing(
        this.from,
        -1,
        beyond((x) => x >= this.from),
      ),
      ...points.filter(({ x }) => this.holds(x)),
      ...crossing(
        this.to,
        -2,
        beyond((x) => x > this.to),
      ),
    ];
  }
}

/**
 * The window of a span prop, the same one while its ends are.
 *
 * @throws RangeError unless both ends are finite and `from` is below `to`.
 */
export function useSpanWindow(span: ChartSpan | null | undefined): SpanWindow | undefined {
  const from = span?.from;
  const to = span?.to;
  return useMemo(() => (from === undefined || to === undefined ? undefined : SpanWindow.of(from, to)), [from, to]);
}
