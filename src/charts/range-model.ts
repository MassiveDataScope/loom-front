import type { ChartPlace } from "./chart-keys.js";
import type { ChartDetailContent, ChartPointer, ChartReading } from "./chart-model.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { ChartLabels } from "./labels.js";
import { RANGE_SERIES, RangeBand } from "./range-band.js";
import type { SeriesData } from "./series-data.js";
import { SeriesModel } from "./series-model.js";
import type { SeriesStyle } from "./series-palette.js";

/** A typical value with its range: one series to move along, each position with three numbers. */
export class RangeModel extends SeriesModel {
  private readonly band = new RangeBand(this.data);

  constructor(
    data: SeriesData,
    typical: SeriesStyle,
    firstRow: number,
    private readonly labels: ChartLabels,
  ) {
    super(data, [typical], firstRow);
  }

  pick({ x }: ChartPointer, scales: PlotScales): ChartPlace | undefined {
    if (this.data.count === 0) return undefined;
    return { position: this.data.nearest(scales.xValueAt(x)), series: 0 };
  }

  override read(place: ChartPlace): ChartReading {
    const reading = super.read(place);
    return { ...reading, value: this.labels.withRange(reading.value, this.rangeText(place.position)) };
  }

  override detail(place: ChartPlace): ChartDetailContent {
    const content = super.detail(place);
    const typical = content.values[0]!;
    const range = {
      column: "range",
      label: this.labels.range,
      paint: typical.paint,
      dash: "",
      glyph: { isBand: true },
      value: this.rangeText(place.position),
      isActive: false,
    } as const;
    return { ...content, values: [typical, range] };
  }

  protected detailSeries(): readonly number[] {
    return [RANGE_SERIES.typical];
  }

  protected xOf(position: number): number {
    return this.data.xAt(position);
  }

  private rangeText(position: number): string {
    if (this.band.isInvertedAt(position)) return this.labels.invertedRange;
    const min = this.data.valueText(RANGE_SERIES.min, position);
    return this.labels.rangeOf(min, this.data.valueText(RANGE_SERIES.max, position));
  }
}
