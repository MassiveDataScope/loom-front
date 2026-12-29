import { BarModel, type Bar } from "./bar-model.js";
import { BarStack, type Segment } from "./bar-stack.js";
import type { ChartPlace } from "./chart-keys.js";
import type { ChartDetailContent, ChartReading, ChartSpot } from "./chart-model.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { ChartLabels } from "./labels.js";
import type { SeriesData, Span } from "./series-data.js";
import type { SeriesStyle } from "./series-palette.js";

/** The series of a row piled one on another, read with the total of their pile. */
export class StackedBarModel extends BarModel {
  protected readonly stack: BarStack;

  constructor(
    data: SeriesData,
    styles: readonly SeriesStyle[],
    firstRow: number,
    protected readonly labels: ChartLabels,
  ) {
    super(data, styles, firstRow);
    this.stack = new BarStack(data, styles.length);
  }

  valueSpan(included: readonly number[]): Span {
    const lowest = Math.min(0, ...included);
    const highest = Math.max(this.top, ...included);
    return [lowest, highest === lowest ? lowest + 1 : highest];
  }

  override read(place: ChartPlace): ChartReading {
    const total = this.stack.totalOf(place.position);
    return { ...super.read(place), ...(total !== undefined && { total: this.labels.formatNumber(total) }) };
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

  /** How high the piles reach. */
  protected get top(): number {
    return this.stack.highest;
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
    return this.stack.segmentOf(series, position, "stacked");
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
