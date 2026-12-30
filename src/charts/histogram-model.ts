import type { ChartPlace } from "./chart-keys.js";
import type { ChartDetailContent, ChartModel, ChartPointer, ChartReading, ChartSpot } from "./chart-model.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { HistogramBin, HistogramBins } from "./histogram-bins.js";
import type { ChartLabels } from "./labels.js";
import type { ChartSelection, IntervalSelection } from "./series.js";
import type { SeriesStyle } from "./series-palette.js";

/** One series whose positions are the intervals. */
export class HistogramModel implements ChartModel<IntervalSelection> {
  readonly seriesCount = 1;

  constructor(
    private readonly data: HistogramBins,
    private readonly style: SeriesStyle,
    private readonly labels: ChartLabels,
  ) {}

  countOf(): number {
    return this.data.bins.length;
  }

  across({ position }: ChartPlace): number {
    return position;
  }

  /** The start of the interval: the one that holds it is read after the bins move. */
  idOf({ position }: ChartPlace): number {
    return this.binAt(position).from;
  }

  positionOf(id: number): number {
    return this.data.binOf(id);
  }

  read({ position }: ChartPlace): ChartReading {
    const bin = this.binAt(position);
    return {
      name: this.data.columnTitle,
      at: this.labels.interval(bin.from, bin.to, bin.includesTo),
      series: this.labels.count,
      value: this.labels.formatNumber(bin.count),
    };
  }

  detail(place: ChartPlace): ChartDetailContent {
    const { name, at, series, value } = this.read(place);
    return { name, at, values: [{ ...this.style, label: series, value, isActive: true }] };
  }

  spot({ position }: ChartPlace): ChartSpot {
    const { from, to, count } = this.binAt(position);
    return { x: (from + to) / 2, halfWidth: (to - from) / 2, y: count, paint: this.style.paint, series: 0 };
  }

  spots(place: ChartPlace): readonly ChartSpot[] {
    return [this.spot(place)];
  }

  pick({ x }: ChartPointer, scales: PlotScales): ChartPlace {
    return { position: this.data.binOf(scales.xValueAt(x)), series: 0 };
  }

  selectionOf({ position }: ChartPlace): IntervalSelection {
    const { from, to, count, includesTo } = this.binAt(position);
    return { kind: "interval", from, to, count, includesTo };
  }

  locate(selection: ChartSelection): ChartPlace | undefined {
    if (selection.kind !== "interval") return undefined;
    const position = this.data.bins.findIndex(({ from, to }) => from === selection.from && to === selection.to);
    return position < 0 ? undefined : { position, series: 0 };
  }

  private binAt(position: number): HistogramBin {
    return this.data.bins[position]!;
  }
}
