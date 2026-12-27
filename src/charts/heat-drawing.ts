import type { PlotContent } from "./engine/canvas-plot.js";
import type { PlotTiles } from "./engine/shape-painter.js";
import type { HeatGrid } from "./heat-grid.js";
import type { HeatScale } from "./heat-scale.js";
import type { ChartLabels } from "./labels.js";
import type { TileLook } from "./textures.js";

/** A grid as the engine draws it: one layer of tiles for each step in use, lowest first and no data last. */
export class HeatDrawing {
  static of(grid: HeatGrid, scale: HeatScale, { formatNumber }: ChartLabels): PlotContent {
    const columns = grid.columns.names;
    const rows = grid.rows.names;
    // Read now, so that a drawing kept while the next rows load does not ask a source that has moved on.
    const layers = HeatDrawing.layers(grid, scale);
    return {
      isTime: false,
      x: [-0.5, columns.length - 0.5],
      y: [-0.5, rows.length - 0.5],
      rules: [],
      formatNumber,
      categories: { count: columns.length, label: (place) => columns[place] ?? "" },
      rows: { places: rows.map((_, row) => row), label: (place) => rows[place] ?? "" },
      lines: () => [],
      shapes: () => layers,
    };
  }

  private static layers(grid: HeatGrid, scale: HeatScale): PlotTiles[] {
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
