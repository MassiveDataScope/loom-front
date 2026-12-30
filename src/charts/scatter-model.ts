import type { ChartPlace } from "./chart-keys.js";
import type { ChartDetailContent, ChartModel, ChartPointer, ChartReading, ChartSpot } from "./chart-model.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { ScatterRows } from "./scatter-rows.js";
import type { ChartSelection, RowSelection } from "./series.js";
import type { SeriesData, Span } from "./series-data.js";
import type { SeriesStyle } from "./series-palette.js";

/** How close, in pixels, a pointer has to be to a point to read it. */
const REACH = 24;

export interface ScatterPoint {
  readonly x: number;
  readonly y: number;
}

/** Points of two measures, one series per group. Positions within a group run along x. */
export class ScatterModel implements ChartModel<RowSelection> {
  private readonly data: SeriesData;
  private readonly groups: ScatterRows["groups"];

  /** @param styles - One for each group of `rows`, in their order. */
  constructor(
    { data, groups }: ScatterRows,
    private readonly styles: readonly SeriesStyle[],
    private readonly yTitle: string,
    private readonly firstRow: number,
  ) {
    this.data = data;
    this.groups = groups;
  }

  get seriesCount(): number {
    return this.groups.length;
  }

  countOf(series: number): number {
    return this.groups[series]?.length ?? 0;
  }

  /** The point of the other group nearest along x. */
  across(place: ChartPlace, series: number): number {
    const x = this.data.xAt(this.rowPosition(place));
    const members = this.groups[series]!;
    let low = 0;
    let high = members.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.data.xAt(members[middle]!) < x) low = middle + 1;
      else high = middle;
    }
    const before = members[low - 1];
    return before !== undefined && x - this.data.xAt(before) <= this.data.xAt(members[low]!) - x ? low - 1 : low;
  }

  idOf(place: ChartPlace): number {
    return this.firstRow + this.data.rowAt(this.rowPosition(place));
  }

  positionOf(id: number, series: number): number {
    const position = this.data.positionOfRow(id - this.firstRow);
    return Math.max(0, this.groups[series]?.indexOf(position) ?? 0);
  }

  read(place: ChartPlace): ChartReading {
    const position = this.rowPosition(place);
    return {
      name: this.data.xTitle,
      at: this.data.xText(position),
      series: this.seriesText(place.series),
      value: this.data.valueText(0, position),
    };
  }

  detail(place: ChartPlace): ChartDetailContent {
    const { name, at, series, value } = this.read(place);
    return { name, at, values: [{ ...this.styles[place.series]!, label: series, value, isActive: true }] };
  }

  spot(place: ChartPlace): ChartSpot {
    const position = this.rowPosition(place);
    return {
      x: this.data.xAt(position),
      y: this.data.valueAt(0, position),
      paint: this.styles[place.series]!.paint,
      series: place.series,
    };
  }

  spots(place: ChartPlace): readonly ChartSpot[] {
    return [this.spot(place)];
  }

  pick({ x, y }: ChartPointer, scales: PlotScales): ChartPlace | undefined {
    let nearest: ChartPlace | undefined;
    let least = REACH;
    this.groups.forEach((members, series) => {
      members.forEach((member, position) => {
        const across = scales.x(this.data.xAt(member)) - x;
        if (Math.abs(across) > least) return;
        const apart = Math.hypot(across, scales.y(this.data.valueAt(0, member)!) - y);
        if (apart > least) return;
        least = apart;
        nearest = { position, series };
      });
    });
    return nearest;
  }

  selectionOf(place: ChartPlace): RowSelection {
    const series = this.styles[place.series]!.column;
    return { kind: "row", series, row: this.data.rowAt(this.rowPosition(place)) };
  }

  locate(selection: ChartSelection): ChartPlace | undefined {
    if (selection.kind !== "row") return undefined;
    const series = this.styles.findIndex(({ column }) => column === selection.series);
    const position = this.groups[series]?.indexOf(this.data.positionOfRow(selection.row)) ?? -1;
    return position < 0 ? undefined : { position, series };
  }

  /**
   * The points of a group that a drawing this large can show apart: one for each cell of `cell` pixels, and those at
   * the ends of either axis. Each is a point of the group, so it still leads to its row.
   */
  shownPoints(series: number, x: Span, y: Span, size: { width: number; height: number }, cell: number): ScatterPoint[] {
    const across = size.width / cell / (x[1] - x[0] || 1);
    const up = size.height / cell / (y[1] - y[0] || 1);
    const columns = Math.ceil(size.width / cell) + 1;
    const cells = new Map<number, ScatterPoint>();
    let ends: ScatterPoint[] = [];
    for (const member of this.groups[series]!) {
      const point = { x: this.data.xAt(member), y: this.data.valueAt(0, member)! };
      const key = Math.floor((point.y - y[0]) * up) * columns + Math.floor((point.x - x[0]) * across);
      if (!cells.has(key)) cells.set(key, point);
      const [left, , low, high] = ends;
      ends = [left ?? point, point, !low || point.y < low.y ? point : low, !high || point.y > high.y ? point : high];
    }
    const shown = new Set(cells.values());
    const held = new Set([...shown].map((point) => `${point.x} ${point.y}`));
    for (const end of ends) if (!held.has(`${end.x} ${end.y}`)) shown.add(end);
    return [...shown];
  }

  private rowPosition({ position, series }: ChartPlace): number {
    return this.groups[series]![position]!;
  }

  /** Which measure a value is of, after the group's name when there are groups. */
  private seriesText(series: number): string {
    const name = this.styles[series]?.label ?? this.yTitle;
    return name === this.yTitle ? name : `${name} · ${this.yTitle}`;
  }
}
