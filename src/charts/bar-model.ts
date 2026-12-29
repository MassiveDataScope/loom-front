import type { ChartPlace } from "./chart-keys.js";
import type { ChartPointer, ChartSpot } from "./chart-model.js";
import type { Segment } from "./bar-stack.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { Span } from "./series-data.js";
import { SeriesModel } from "./series-model.js";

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
