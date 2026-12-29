import type { ChartPlace } from "./chart-keys.js";
import type { ChartPointer } from "./chart-model.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import { SeriesModel } from "./series-model.js";

/** Lines and areas: every series is read at once at one x. */
export class LineModel extends SeriesModel {
  /** The nearest x, and there the series nearest in height; the first one when none has a value there. */
  pick({ x, y }: ChartPointer, scales: PlotScales): ChartPlace | undefined {
    if (this.data.count === 0) return undefined;
    const position = this.data.nearest(scales.xValueAt(x));
    const distances = this.styles.map((_, series) => {
      const value = this.data.valueAt(series, position);
      return value === null ? Number.POSITIVE_INFINITY : Math.abs(scales.y(value) - y);
    });
    return { position, series: Math.max(0, distances.indexOf(Math.min(...distances))) };
  }

  protected detailSeries(): readonly number[] {
    return this.styles.map((_, series) => series);
  }

  protected xOf(position: number): number {
    return this.data.xAt(position);
  }
}
