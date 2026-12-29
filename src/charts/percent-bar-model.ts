import type { Segment } from "./bar-stack.js";
import type { ChartPlace } from "./chart-keys.js";
import type { ChartReading } from "./chart-model.js";
import { StackedBarModel } from "./stacked-bar-model.js";

/** Piles that fill a hundred: each segment is the share of its row's total, and each value is read with it. */
export class PercentBarModel extends StackedBarModel {
  override read(place: ChartPlace): ChartReading {
    const reading = super.read(place);
    const share = this.stack.shareOf(place.series, place.position);
    if (share === undefined) return reading;
    return { ...reading, value: this.labels.withShare(reading.value, this.labels.formatShare(share)) };
  }

  protected override get top(): number {
    return 100;
  }

  protected override segmentOf(series: number, position: number): Segment | null {
    return this.stack.segmentOf(series, position, "percent");
  }
}
