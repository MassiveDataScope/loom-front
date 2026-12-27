import type { SeriesData } from "./series-data.js";

/** The series of a range chart's data, in the order it reads them. */
export const RANGE_SERIES = { typical: 0, min: 1, max: 2 } as const;

/** The band between the minimum and the maximum of each position. */
export class RangeBand {
  constructor(private readonly data: SeriesData) {}

  /** `null` where there is no band: a missing end, or a minimum above its maximum. */
  at(position: number): { readonly low: number; readonly high: number } | null {
    const [low, high] = this.endsAt(position);
    return low === null || high === null || low > high ? null : { low, high };
  }

  isInvertedAt(position: number): boolean {
    const [low, high] = this.endsAt(position);
    return low !== null && high !== null && low > high;
  }

  /** The positions whose minimum is above their maximum. */
  inverted(): number[] {
    return Array.from({ length: this.data.count }, (_, position) => position).filter((position) =>
      this.isInvertedAt(position),
    );
  }

  private endsAt(position: number): readonly [number | null, number | null] {
    return [this.data.valueAt(RANGE_SERIES.min, position), this.data.valueAt(RANGE_SERIES.max, position)];
  }
}
