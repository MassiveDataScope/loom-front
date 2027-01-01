import type { ChartPlace } from "./chart-keys.js";
import type { ChartDetailContent, ChartPointer, ChartReading, ChartSpot } from "./chart-model.js";
import { BarStack, type BarLayout, type Segment } from "./bar-stack.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { ChartLabels } from "./labels.js";
import type { Glyph } from "./marks.js";
import type { SeriesData, Span } from "./series-data.js";
import { SeriesModel } from "./series-model.js";
import type { SeriesStyle } from "./series-palette.js";

/** The style of a series of bars, told apart without colour by the texture of its boxes. */
export type BarStyle = SeriesStyle & { readonly glyph: Extract<Glyph, { readonly hatch: unknown }> };

export interface Bar {
  readonly x1: number;
  readonly x2: number;
  /** Where the bar starts on the value axis; zero when absent. */
  readonly from?: number;
  readonly y: number;
}

/** Bars over categories: each row has a slot one unit wide, centred on its place. */
export abstract class BarModel extends SeriesModel {
  /** The part of a category's slot its bars fill, leaving a gap to the next one. */
  protected static readonly FILLED = 0.8;

  constructor(
    data: SeriesData,
    override readonly styles: readonly BarStyle[],
    firstRow: number,
  ) {
    super(data, styles, firstRow);
  }

  /** The name of each category, as the source shows it now. */
  categoryNames(): string[] {
    return Array.from({ length: this.data.count }, (_, position) => this.data.xText(position));
  }

  /** What the value axis has to hold: zero, the bars and the given values. */
  abstract valueSpan(included: readonly number[]): Span;

  pick(pointer: ChartPointer, scales: PlotScales): ChartPlace {
    const [along, across] = scales.horizontal ? [pointer.y, pointer.x] : [pointer.x, pointer.y];
    const value = scales.xValueAt(along);
    const position = Math.min(this.data.count - 1, Math.max(0, Math.round(value)));
    return { position, series: this.seriesAt(position, value, across, scales) };
  }

  /** The bars of a series. A missing value has no bar. */
  boxesOf(series: number): Bar[] {
    const boxes = [];
    for (let position = 0; position < this.data.count; position += 1) {
      const segment = this.segmentOf(series, position);
      if (!segment) continue;
      boxes.push(this.boxOf(this.xOf(position, series) - this.barWidth / 2, segment));
    }
    return boxes;
  }

  override spot(place: ChartPlace): ChartSpot {
    return { ...super.spot(place), halfWidth: this.barWidth / 2 };
  }

  protected boxOf(x1: number, [, y]: Segment): Bar {
    return { x1, x2: x1 + this.barWidth, y };
  }

  protected detailSeries({ series }: ChartPlace): readonly number[] {
    return [series];
  }

  /** How much of the slot, in units of x, one bar takes. */
  protected abstract get barWidth(): number;

  /** Where the bar of a value starts and ends; `null` when there is nothing to draw. */
  protected abstract segmentOf(series: number, position: number): Segment | null;

  /**
   * The series a pointer is on, within the slot of `position`.
   *
   * @param along - The pointer on the axis of the categories, in values.
   * @param across - The pointer on the other axis, in pixels.
   */
  protected abstract seriesAt(position: number, along: number, across: number, scales: PlotScales): number;
}

/** The series of a row side by side, each bar from zero. */
export class GroupedBarModel extends BarModel {
  valueSpan(included: readonly number[]): Span {
    return this.data.valueSpan([0, ...included]);
  }

  protected xOf(position: number, series: number): number {
    return position - BarModel.FILLED / 2 + (series + 0.5) * this.barWidth;
  }

  protected get barWidth(): number {
    return BarModel.FILLED / this.seriesCount;
  }

  protected segmentOf(series: number, position: number): Segment | null {
    const value = this.data.valueAt(series, position);
    return value === null ? null : [0, value];
  }

  protected seriesAt(position: number, along: number): number {
    const series = Math.floor((along - position + BarModel.FILLED / 2) / this.barWidth);
    return Math.min(this.seriesCount - 1, Math.max(0, series));
  }
}

/** The labels piles are read with. */
export type StackedBarLabels = Pick<ChartLabels, "formatNumber" | "formatShare" | "withShare">;

/**
 * The series of a row piled one on another, read with the total of their pile. In percent each pile fills a hundred:
 * a segment is the share of its row's total, and each value is read with it.
 */
export class StackedBarModel extends BarModel {
  private readonly stack: BarStack;

  constructor(
    data: SeriesData,
    styles: readonly BarStyle[],
    firstRow: number,
    private readonly layout: Exclude<BarLayout, "grouped">,
    private readonly labels: StackedBarLabels,
  ) {
    super(data, styles, firstRow);
    this.stack = new BarStack(data, styles.length);
  }

  valueSpan(included: readonly number[]): Span {
    const lowest = Math.min(0, ...included);
    const highest = Math.max(this.layout === "percent" ? 100 : this.stack.highest, ...included);
    return [lowest, highest === lowest ? lowest + 1 : highest];
  }

  override read(place: ChartPlace): ChartReading {
    const reading = super.read(place);
    const total = this.stack.totalOf(place.position);
    const share = this.layout === "percent" ? this.stack.shareOf(place.series, place.position) : undefined;
    return {
      ...reading,
      ...(share !== undefined && { value: this.labels.withShare(reading.value, this.labels.formatShare(share)) }),
      ...(total !== undefined && { total: this.labels.formatNumber(total) }),
    };
  }

  override detail(place: ChartPlace): ChartDetailContent {
    const content = super.detail(place);
    const { value, total } = this.read(place);
    return {
      ...content,
      values: content.values.map((entry) => ({ ...entry, value })),
      ...(total !== undefined && { total }),
    };
  }

  /** A segment is marked in its middle, as its ends are its neighbours' too. */
  override spot(place: ChartPlace): ChartSpot {
    const segment = this.segmentOf(place.series, place.position);
    return { ...super.spot(place), y: segment && (segment[0] + segment[1]) / 2 };
  }

  protected override boxOf(x1: number, segment: Segment): Bar {
    return { ...super.boxOf(x1, segment), from: segment[0] };
  }

  protected xOf(position: number): number {
    return position;
  }

  protected get barWidth(): number {
    return BarModel.FILLED;
  }

  protected segmentOf(series: number, position: number): Segment | null {
    return this.stack.segmentOf(series, position, this.layout);
  }

  /** The series whose segment is nearest to the pointer. */
  protected seriesAt(position: number, _along: number, across: number, scales: PlotScales): number {
    const distances = this.styles.map((_, series) => {
      const segment = this.segmentOf(series, position);
      if (!segment) return Number.POSITIVE_INFINITY;
      const [one, other] = [scales.y(segment[0]), scales.y(segment[1])];
      return Math.max(0, Math.min(one, other) - across, across - Math.max(one, other));
    });
    return Math.max(0, distances.indexOf(Math.min(...distances)));
  }
}
