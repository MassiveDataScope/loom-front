import type { ChartPlace } from "./chart-keys.js";
import type { ChartPointer, ChartSpot } from "./chart-model.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import { SeriesModel } from "./series-model.js";

/** The part of a category's slot its bars fill, leaving a gap to the next one. */
const FILLED = 0.8;

/** Grouped bars: each row has a slot one unit wide, centred on its place, with one bar per series. */
export class BarModel extends SeriesModel {
  pick({ x }: ChartPointer, scales: PlotScales): ChartPlace {
    const value = scales.xValueAt(x);
    const position = Math.min(this.data.count - 1, Math.max(0, Math.round(value)));
    const series = Math.floor((value - position + FILLED / 2) / this.barWidth);
    return { position, series: Math.min(this.seriesCount - 1, Math.max(0, series)) };
  }

  /** The bars of a series, as spans of x from zero to their value. A missing value has no bar. */
  boxesOf(series: number): { readonly x1: number; readonly x2: number; readonly y: number }[] {
    const boxes = [];
    for (let position = 0; position < this.data.count; position += 1) {
      const y = this.data.valueAt(series, position);
      if (y === null) continue;
      const x1 = position - FILLED / 2 + series * this.barWidth;
      boxes.push({ x1, x2: x1 + this.barWidth, y });
    }
    return boxes;
  }

  override spot(place: ChartPlace): ChartSpot {
    return { ...super.spot(place), halfWidth: this.barWidth / 2 };
  }

  protected detailSeries({ series }: ChartPlace): readonly number[] {
    return [series];
  }

  protected xOf(position: number, series: number): number {
    return position - FILLED / 2 + (series + 0.5) * this.barWidth;
  }

  private get barWidth(): number {
    return FILLED / this.seriesCount;
  }
}
