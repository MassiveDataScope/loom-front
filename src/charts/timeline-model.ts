import type { ChartPlace } from "./chart-keys.js";
import type { ChartDetailContent, ChartModel, ChartPointer, ChartReading, ChartSpot } from "./chart-model.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { ChartLabels } from "./labels.js";
import { MIN_TILE_WIDTH } from "./marks.js";
import type { ChartSelection, RowSelection } from "./series.js";
import type { StateLooks } from "./state-looks.js";
import type { PlacedSpan, TimelineLayout } from "./timeline-layout.js";
import type { TimelineRows } from "./timeline-rows.js";

/** Half of what a span takes of its height. */
export const SPAN_HALF = 0.4;
/** Pixels beside a span within which a pointer still means it. */
const REACH = 8;

export interface TimelineModelOptions {
  readonly rows: TimelineRows;
  readonly layout: TimelineLayout;
  readonly looks: StateLooks;
  readonly labels: ChartLabels;
  /** Rows that left the source before the first one it holds. */
  readonly firstRow: number;
  /** Whether the product said what instant it is. */
  readonly hasNow: boolean;
}

/** A timeline read span by span: each lane is a series and its spans, in time order, the positions along it. */
export class TimelineModel implements ChartModel<RowSelection> {
  private readonly places: ReadonlyMap<number, ChartPlace>;

  constructor(private readonly options: TimelineModelOptions) {
    this.places = new Map(
      options.layout.lanes.flatMap((spans, series) =>
        spans.map(({ row }, position) => [row, { position, series }] as const),
      ),
    );
  }

  get seriesCount(): number {
    return this.options.layout.lanes.length;
  }

  countOf(series: number): number {
    return this.options.layout.lanes[series]!.length;
  }

  /** The span of another lane nearest in time: the one with the least time between, then by start. */
  across(place: ChartPlace, series: number): number {
    const from = this.spanAt(place);
    const gap = ({ start, until }: PlacedSpan) => Math.max(0, start - from.until, from.start - until);
    const distance = ({ start }: PlacedSpan) => Math.abs(start - from.start);
    const spans = this.options.layout.lanes[series]!;
    let nearest = 0;
    spans.forEach((span, at) => {
      const held = spans[nearest]!;
      if ((gap(span) - gap(held) || distance(span) - distance(held)) < 0) nearest = at;
    });
    return nearest;
  }

  /** The row in the whole result. */
  idOf(place: ChartPlace): number {
    return this.options.firstRow + this.spanAt(place).row;
  }

  positionOf(id: number): number {
    return this.places.get(id - this.options.firstRow)?.position ?? 0;
  }

  seriesOf(id: number): number {
    return this.places.get(id - this.options.firstRow)?.series ?? 0;
  }

  read(place: ChartPlace): ChartReading {
    const { rows, looks, labels } = this.options;
    const span = this.spanAt(place);
    return {
      name: rows.titleOf("lane"),
      at: rows.lanes.names[span.lane]!,
      series: looks.of(span.state).text,
      value: labels.spanOf(rows.textOf(span.row, "start"), this.endOf(span), this.durationOf(span)),
    };
  }

  detail(place: ChartPlace): ChartDetailContent {
    const { rows, looks, labels } = this.options;
    const span = this.spanAt(place);
    const { name, at, series } = this.read(place);
    const tile = looks.of(span.state);
    const duration = this.durationOf(span);
    const state = { column: rows.names.state, label: rows.titleOf("state"), value: series, isActive: true };
    return {
      name,
      at,
      values: [{ ...state, paint: tile.paint, dash: "", glyph: { tile } }],
      facts: [
        { label: labels.startsAt, value: rows.textOf(span.row, "start") },
        { label: labels.endsAt, value: this.endOf(span) },
        ...(duration === undefined ? [] : [{ label: labels.duration, value: duration }]),
      ],
    };
  }

  spot(place: ChartPlace): ChartSpot {
    const { start, until, height, state } = this.spanAt(place);
    const area = {
      x1: start,
      x2: until,
      y1: height - SPAN_HALF,
      y2: height + SPAN_HALF,
      isLow: height > (this.options.layout.heights - 1) / 2,
    };
    const { paint } = this.options.looks.of(state);
    return { x: start / 2 + until / 2, y: height, area, paint, series: place.series };
  }

  spots(place: ChartPlace): readonly ChartSpot[] {
    return [this.spot(place)];
  }

  /** The span at the height under the pointer that is nearest to it, the shorter of two as near. */
  pick({ x, y }: ChartPointer, scales: PlotScales): ChartPlace | undefined {
    const height = this.heightAt(y, scales);
    const distance = ({ start, until }: PlacedSpan) => {
      const from = scales.x(start);
      return Math.max(0, from - x, x - Math.max(scales.x(until), from + MIN_TILE_WIDTH));
    };
    let best: { place: ChartPlace; away: number; length: number } | undefined;
    this.options.layout.lanes.forEach((spans, series) => {
      spans.forEach((span, position) => {
        if (span.height !== height) return;
        const [away, length] = [distance(span), span.until - span.start];
        if (away <= REACH && (!best || (away - best.away || length - best.length) < 0)) {
          best = { place: { position, series }, away, length };
        }
      });
    });
    return best?.place;
  }

  private heightAt(y: number, scales: PlotScales): number {
    const away = (height: number) => Math.abs(scales.y(height) - y);
    let nearest = 0;
    for (let height = 1; height < this.options.layout.heights; height += 1) {
      if (away(height) < away(nearest)) nearest = height;
    }
    return nearest;
  }

  selectionOf(place: ChartPlace): RowSelection {
    return { kind: "row", series: this.options.rows.names.state, row: this.spanAt(place).row };
  }

  locate(selection: ChartSelection): ChartPlace | undefined {
    if (selection.kind !== "row" || selection.series !== this.options.rows.names.state) return undefined;
    return this.places.get(selection.row);
  }

  private endOf({ row, end }: PlacedSpan): string {
    return end === null ? this.options.labels.stillRunning : this.options.rows.textOf(row, "end");
  }

  /** `undefined` for a span that runs while nothing says what instant it is. */
  private durationOf({ start, end, until }: PlacedSpan): string | undefined {
    const { rows, labels, hasNow } = this.options;
    if (end === null && !hasNow) return undefined;
    return rows.isTime ? labels.formatDuration(until - start) : labels.formatNumber(until - start);
  }

  private spanAt({ position, series }: ChartPlace): PlacedSpan {
    return this.options.layout.lanes[series]![position]!;
  }
}
