import { LanePacking } from "./lane-packing.js";
import type { TimelineRows, TimelineSpan } from "./timeline-rows.js";

export interface PlacedSpan extends TimelineSpan {
  /** Where it is drawn to: its end, or the current instant while it runs. */
  readonly until: number;
  /** The height it sits at, counted from the top of the whole chart. */
  readonly height: number;
}

/** The spans of a timeline, each lane in time order and as tall as its overlaps ask. */
export class TimelineLayout {
  private constructor(
    /** The spans of each lane, by start and then by row. */
    readonly lanes: readonly (readonly PlacedSpan[])[],
    /** The first height of each lane and how many it takes. */
    readonly bands: readonly (readonly [first: number, count: number])[],
    /** How many heights there are in all. */
    readonly heights: number,
    /** The earliest and the latest instant drawn. */
    readonly extent: readonly [number, number],
  ) {}

  /** @param now - Where a running span is drawn to; without it, the latest instant the rows hold. */
  static of(rows: TimelineRows, now: number | undefined): TimelineLayout {
    const [first, last] = rows.extent;
    const current = now ?? last;
    const held = rows.lanes.names.map(() => [] as Omit<PlacedSpan, "height">[]);
    for (const span of rows.spans) {
      held[span.lane]!.push({ ...span, until: span.end ?? Math.max(current, span.start) });
    }
    let heights = 0;
    let latest = first;
    const bands: (readonly [number, number])[] = [];
    const lanes = held.map((spans) => {
      spans.sort((one, other) => one.start - other.start || one.row - other.row);
      const packing = LanePacking.of(spans.map(({ start, until }) => ({ start, end: until })));
      const top = heights;
      bands.push([top, packing.count]);
      heights += packing.count;
      for (const { until } of spans) latest = Math.max(latest, until);
      return spans.map((span, at) => ({ ...span, height: top + packing.heights[at]! }));
    });
    return new TimelineLayout(lanes, bands, heights, [first, latest]);
  }
}
