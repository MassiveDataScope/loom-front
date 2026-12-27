/** The numbers to pile, by series and by row. */
export interface StackedValues {
  readonly count: number;
  valueAt(series: number, position: number): number | null;
}

/** Where a segment starts and ends on the value axis. */
export type Segment = readonly [from: number, to: number];

/** How the bars of a row lie: side by side, one on another, or one on another filling a hundred. */
export type BarLayout = "grouped" | "stacked" | "percent";

/** The values of each row piled one on another. A null takes no room. */
export class BarStack {
  constructor(
    private readonly data: StackedValues,
    private readonly seriesCount: number,
  ) {}

  /** The first value below zero, by row and then series: no pile of it has an honest total. */
  firstNegative(): { readonly position: number; readonly series: number } | undefined {
    for (let position = 0; position < this.data.count; position += 1) {
      for (let series = 0; series < this.seriesCount; series += 1) {
        if ((this.data.valueAt(series, position) ?? 0) < 0) return { position, series };
      }
    }
    return undefined;
  }

  /** The sum of a row's values, as doubles add; `undefined` when all are null. */
  totalOf(position: number): number | undefined {
    let total: number | undefined;
    for (let series = 0; series < this.seriesCount; series += 1) {
      const value = this.data.valueAt(series, position);
      if (value !== null) total = (total ?? 0) + value;
    }
    return total;
  }

  /** The part of its row's total a value is, out of 100; `undefined` for a null or a total of zero. */
  shareOf(series: number, position: number): number | undefined {
    const value = this.data.valueAt(series, position);
    const total = this.totalOf(position);
    return value === null || !total ? undefined : (value / total) * 100;
  }

  /** The segment of a value over those of the series before it; `null` when there is nothing to draw. */
  segmentOf(series: number, position: number, layout: "stacked" | "percent"): Segment | null {
    const sizeOf = (one: number) =>
      layout === "percent" ? this.shareOf(one, position) : (this.data.valueAt(one, position) ?? undefined);
    const size = sizeOf(series);
    if (size === undefined) return null;
    let from = 0;
    for (let below = 0; below < series; below += 1) from += sizeOf(below) ?? 0;
    return [from, from + size];
  }

  /** The highest any pile reaches. */
  get highest(): number {
    let highest = 0;
    for (let position = 0; position < this.data.count; position += 1) {
      highest = Math.max(highest, this.totalOf(position) ?? 0);
    }
    return highest;
  }
}
