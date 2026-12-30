import type { ChartPlace } from "./chart-keys.js";
import type { ChartDetailContent, ChartModel, ChartPointer, ChartReading, ChartSpot } from "./chart-model.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { ChartSelection, RowSelection } from "./series.js";
import type { SeriesData } from "./series-data.js";
import type { SeriesStyle } from "./series-palette.js";

/** A chart whose series share their positions along x, one row each: lines, areas and bars. */
export abstract class SeriesModel implements ChartModel<RowSelection> {
  constructor(
    protected readonly data: SeriesData,
    protected readonly styles: readonly SeriesStyle[],
    /** Rows that left the source before the first one it holds. */
    private readonly firstRow: number,
  ) {}

  get seriesCount(): number {
    return this.styles.length;
  }

  countOf(): number {
    return this.data.count;
  }

  across({ position }: ChartPlace): number {
    return position;
  }

  idOf({ position }: ChartPlace): number {
    return this.firstRow + this.data.rowAt(position);
  }

  positionOf(id: number): number | undefined {
    const row = id - this.firstRow;
    const position = this.data.positionOfRow(row);
    if (position >= 0) return position;
    return this.data.hides(row) ? undefined : 0;
  }

  read(place: ChartPlace): ChartReading {
    return {
      name: this.data.xTitle,
      at: this.data.xText(place.position),
      series: this.styles[place.series]?.label ?? "",
      value: this.data.valueText(place.series, place.position),
    };
  }

  detail(place: ChartPlace): ChartDetailContent {
    return {
      name: this.data.xTitle,
      at: this.data.xText(place.position),
      values: this.detailSeries(place).map((series) => ({
        ...this.styles[series]!,
        value: this.data.valueText(series, place.position),
        isActive: series === place.series,
      })),
    };
  }

  spot({ position, series }: ChartPlace): ChartSpot {
    return {
      x: this.xOf(position, series),
      y: this.data.valueAt(series, position),
      paint: this.styles[series]!.paint,
      series,
    };
  }

  spots(place: ChartPlace): readonly ChartSpot[] {
    return this.detailSeries(place).map((series) => this.spot({ position: place.position, series }));
  }

  selectionOf({ position, series }: ChartPlace): RowSelection | undefined {
    const column = this.styles[series]?.column;
    return column === undefined ? undefined : { kind: "row", series: column, row: this.data.rowAt(position) };
  }

  locate(selection: ChartSelection): ChartPlace | undefined {
    if (selection.kind !== "row") return undefined;
    const position = this.data.positionOfRow(selection.row);
    const series = this.styles.findIndex(({ column }) => column === selection.series);
    return position < 0 || series < 0 ? undefined : { position, series };
  }

  abstract pick(pointer: ChartPointer, scales: PlotScales): ChartPlace | undefined;

  /** The series told about together with a place. */
  protected abstract detailSeries(place: ChartPlace): readonly number[];

  protected abstract xOf(position: number, series: number): number;
}
