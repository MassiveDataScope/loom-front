import type { PlotContent } from "./engine/canvas-plot.js";
import type { PlotTiles } from "./engine/shape-painter.js";
import type { HeatGrid } from "./heat-grid.js";
import type { HeatScale } from "./heat-scale.js";
import type { ChartLabels } from "./labels.js";
import type { Span } from "./series-data.js";
import type { TileLook } from "./textures.js";

/** A grid as the engine draws it: one layer of tiles for each step in use, lowest first and no data last. */
export class HeatDrawing implements PlotContent {
  readonly isTime = false;
  readonly x: Span;
  readonly y: Span;
  readonly rules: readonly number[] = [];
  readonly formatNumber: (value: number) => string;
  readonly categories: NonNullable<PlotContent["categories"]>;
  readonly rows: NonNullable<PlotContent["rows"]>;
  private readonly layers: readonly PlotTiles[];

  constructor(grid: HeatGrid, scale: HeatScale, { formatNumber }: ChartLabels) {
    const columns = grid.columns.names;
    const rows = grid.rows.names;
    // Read now, so that a drawing kept while the next rows load does not ask a source that has moved on.
    this.layers = HeatDrawing.layersOf(grid, scale);
    this.x = [-0.5, columns.length - 0.5];
    this.y = [-0.5, rows.length - 0.5];
    this.formatNumber = formatNumber;
    this.categories = { count: columns.length, label: (place) => columns[place] ?? "" };
    this.rows = { places: rows.map((_, row) => row), label: (place) => rows[place] ?? "" };
  }

  lines(): readonly [] {
    return [];
  }

  shapes(): readonly PlotTiles[] {
    return this.layers;
  }

  private static layersOf(grid: HeatGrid, scale: HeatScale): PlotTiles[] {
    const tiles = new Map<TileLook, PlotTiles["tiles"][number][]>();
    for (let row = 0; row < grid.rows.names.length; row += 1) {
      for (let column = 0; column < grid.columns.names.length; column += 1) {
        const step = scale.stepOf(grid.valueAt(column, row));
        const held = tiles.get(step) ?? [];
        held.push({ x1: column - 0.5, x2: column + 0.5, y1: row - 0.5, y2: row + 0.5 });
        tiles.set(step, held);
      }
    }
    // By the number of the step's token, with no data, which has none, after them all.
    return [...tiles]
      .sort(([one], [other]) => one.paint.localeCompare(other.paint))
      .map(([step, held]) => ({ ...step, tiles: held }));
  }
}
