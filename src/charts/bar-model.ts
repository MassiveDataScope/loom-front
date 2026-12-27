import type { ChartPlace } from "./chart-keys.js";
import type { ChartDetailContent, ChartPointer, ChartReading, ChartSpot } from "./chart-model.js";
import { BarStack, type BarLayout, type Segment } from "./bar-stack.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { ChartLabels } from "./labels.js";
import type { SeriesData, Span } from "./series-data.js";
import { SeriesModel } from "./series-model.js";
import type { SeriesStyle } from "./series-palette.js";

/** The part of a category's slot its bars fill, leaving a gap to the next one. */
const FILLED = 0.8;

export interface Bar {
  readonly x1: number;
  readonly x2: number;
  /** Where the bar starts on the value axis; zero when absent. */
  readonly from?: number;
  readonly y: number;
}

/**
 * Bars over categories: each row has a slot one unit wide, centred on its place, with its series side by side or piled
 * one on another.
 */
export class BarModel extends SeriesModel {
  private readonly stack: BarStack;

  constructor(
    data: SeriesData,
    styles: readonly SeriesStyle[],
    firstRow: number,
    private readonly layout: BarLayout,
    private readonly labels: ChartLabels,
  ) {
    super(data, styles, firstRow);
    this.stack = new BarStack(data, styles.length);
  }

  /** What the value axis has to hold: zero, the bars and the given values. */
  valueSpan(included: readonly number[]): Span {
    if (this.layout === "grouped") return this.data.valueSpan([0, ...included]);
    const top = this.layout === "percent" ? 100 : this.stack.highest;
    const lowest = Math.min(0, ...included);
    const highest = Math.max(top, ...included);
    return [lowest, highest === lowest ? lowest + 1 : highest];
  }

  pick(pointer: ChartPointer, scales: PlotScales): ChartPlace {
    const [along, across] = scales.horizontal ? [pointer.y, pointer.x] : [pointer.x, pointer.y];
    const value = scales.xValueAt(along);
    const position = Math.min(this.data.count - 1, Math.max(0, Math.round(value)));
    if (this.layout === "grouped") {
      const series = Math.floor((value - position + FILLED / 2) / this.barWidth);
      return { position, series: Math.min(this.seriesCount - 1, Math.max(0, series)) };
    }
    const distances = this.styles.map((_, series) => {
      const segment = this.segmentOf(series, position);
      if (!segment) return Number.POSITIVE_INFINITY;
      const [one, other] = [scales.y(segment[0]), scales.y(segment[1])];
      return Math.max(0, Math.min(one, other) - across, across - Math.max(one, other));
    });
    return { position, series: Math.max(0, distances.indexOf(Math.min(...distances))) };
  }

  /** The bars of a series. A missing value has no bar. */
  boxesOf(series: number): Bar[] {
    const boxes = [];
    for (let position = 0; position < this.data.count; position += 1) {
      const segment = this.segmentOf(series, position);
      if (!segment) continue;
      const x1 = this.xOf(position, series) - this.barWidth / 2;
      const [from, y] = segment;
      boxes.push({ x1, x2: x1 + this.barWidth, y, ...(this.layout !== "grouped" && { from }) });
    }
    return boxes;
  }

  override read(place: ChartPlace): ChartReading {
    const reading = super.read(place);
    if (this.layout === "grouped") return reading;
    const total = this.stack.totalOf(place.position);
    return {
      ...reading,
      value: this.valueWithShare(place.series, place.position),
      ...(total !== undefined && { total: this.labels.formatNumber(total) }),
    };
  }

  override detail(place: ChartPlace): ChartDetailContent {
    const content = super.detail(place);
    if (this.layout === "grouped") return content;
    const { value, total } = this.read(place);
    return {
      ...content,
      values: content.values.map((entry) => ({ ...entry, value })),
      ...(total !== undefined && { total }),
    };
  }

  /** A bar of its own is marked at its end; a segment in its middle, as its ends are its neighbours' too. */
  override spot(place: ChartPlace): ChartSpot {
    const spot = { ...super.spot(place), halfWidth: this.barWidth / 2 };
    if (this.layout === "grouped") return spot;
    const segment = this.segmentOf(place.series, place.position);
    return { ...spot, y: segment && (segment[0] + segment[1]) / 2 };
  }

  protected detailSeries({ series }: ChartPlace): readonly number[] {
    return [series];
  }

  protected xOf(position: number, series: number): number {
    return this.layout === "grouped" ? position - FILLED / 2 + (series + 0.5) * this.barWidth : position;
  }

  private segmentOf(series: number, position: number): Segment | null {
    if (this.layout !== "grouped") return this.stack.segmentOf(series, position, this.layout);
    const value = this.data.valueAt(series, position);
    return value === null ? null : [0, value];
  }

  private valueWithShare(series: number, position: number): string {
    const value = this.data.valueText(series, position);
    const share = this.layout === "percent" ? this.stack.shareOf(series, position) : undefined;
    return share === undefined ? value : this.labels.withShare(value, this.labels.formatShare(share));
  }

  private get barWidth(): number {
    return this.layout === "grouped" ? FILLED / this.seriesCount : FILLED;
  }
}
