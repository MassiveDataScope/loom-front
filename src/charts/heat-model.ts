import type { CellMarks } from "./cell-marks.js";
import type { ChartPlace } from "./chart-keys.js";
import type { ChartDetailContent, ChartModel, ChartPointer, ChartReading, ChartSpot } from "./chart-model.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { HeatGrid } from "./heat-grid.js";
import type { HeatScale } from "./heat-scale.js";
import type { ChartLabels } from "./labels.js";
import type { ChartSelection, RowSelection } from "./series.js";

/** A grid read cell by cell: each row of the grid is a series and each column a position along it. */
export class HeatModel implements ChartModel<RowSelection> {
  constructor(
    private readonly grid: HeatGrid,
    private readonly scale: HeatScale,
    private readonly marks: CellMarks,
    private readonly labels: ChartLabels,
  ) {}

  get seriesCount(): number {
    return this.grid.rows.names.length;
  }

  countOf(): number {
    return this.grid.columns.names.length;
  }

  across({ position }: ChartPlace): number {
    return position;
  }

  idOf({ position, series }: ChartPlace): number {
    return this.marks.idOf(this.grid.columns.names[position]!, this.grid.rows.names[series]!);
  }

  positionOf(id: number): number {
    return Math.max(0, this.grid.columns.placeOf(this.marks.namesOf(id)![0]));
  }

  seriesOf(id: number): number {
    return Math.max(0, this.grid.rows.placeOf(this.marks.namesOf(id)![1]));
  }

  read({ position, series }: ChartPlace): ChartReading {
    return {
      name: this.grid.xName,
      at: this.grid.columns.names[position]!,
      series: `${this.grid.yName} ${this.grid.rows.names[series]!}`,
      value: this.grid.textAt(position, series) ?? this.labels.noData,
    };
  }

  detail(place: ChartPlace): ChartDetailContent {
    const { name, at, series, value } = this.read(place);
    const tile = this.scale.stepOf(this.grid.valueAt(place.position, place.series));
    const shown = { column: this.grid.valueName, label: series, value, paint: tile.paint, dash: "", isActive: true };
    return { name, at, values: [{ ...shown, glyph: { tile } }] };
  }

  spot({ position, series }: ChartPlace): ChartSpot {
    const area = {
      x1: position - 0.5,
      x2: position + 0.5,
      y1: series - 0.5,
      y2: series + 0.5,
      isLow: series > (this.seriesCount - 1) / 2,
    };
    return {
      x: position,
      y: series,
      area,
      paint: this.scale.stepOf(this.grid.valueAt(position, series)).paint,
      series,
    };
  }

  spots(place: ChartPlace): readonly ChartSpot[] {
    return [this.spot(place)];
  }

  pick({ x, y }: ChartPointer, scales: PlotScales): ChartPlace {
    const column = Math.round(scales.xValueAt(x));
    const distance = (row: number) => Math.abs(scales.y(row) - y);
    let series = 0;
    for (let row = 1; row < this.seriesCount; row += 1) if (distance(row) < distance(series)) series = row;
    return { position: Math.min(this.countOf() - 1, Math.max(0, column)), series };
  }

  selectionOf({ position, series }: ChartPlace): RowSelection | undefined {
    const row = this.grid.rowAt(position, series);
    if (row === undefined || this.grid.textAt(position, series) === undefined) return undefined;
    return { kind: "row", series: this.grid.valueName, row };
  }

  locate(selection: ChartSelection): ChartPlace | undefined {
    if (selection.kind !== "row" || selection.series !== this.grid.valueName) return undefined;
    const place = this.grid.placeOfRow(selection.row);
    return place && { position: place[0], series: place[1] };
  }
}
