import type { Segment } from "./bar-stack.js";
import { BarModel } from "./bar-model.js";
import type { Span } from "./series-data.js";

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
