import type { PlotContent } from "./engine/canvas-plot.js";
import type { PlotTiles } from "./engine/shape-painter.js";
import type { ChartLabels } from "./labels.js";
import { MIN_TILE_WIDTH } from "./marks.js";
import type { StateLook, StateLooks } from "./state-looks.js";
import { TimeAxisFormat } from "./time-axis-format.js";
import type { TimelineLayout } from "./timeline-layout.js";
import { SPAN_HALF } from "./timeline-model.js";
import type { TimelineRows } from "./timeline-rows.js";

/** A timeline as the engine draws it: one layer of tiles for each state there is, and a rule between lanes. */
export class TimelineDrawing {
  static of(rows: TimelineRows, layout: TimelineLayout, looks: StateLooks, labels: ChartLabels): PlotContent {
    const names = [...rows.lanes.names];
    const [first, last] = layout.extent;
    // One instant alone is given a second on each side.
    const margin = first === last ? 1000 : 0;
    const span = [first - margin, last + margin] as const;
    const places = layout.bands.map(([top, count]) => top + (count - 1) / 2);
    const laneAt = new Map(places.map((place, lane) => [place, names[lane]!]));
    const layers = TimelineDrawing.layers(layout, looks);
    return {
      isTime: rows.isTime,
      x: span,
      y: [-0.5, layout.heights - 0.5],
      rules: layout.bands.slice(1).map(([top]) => top - 0.5),
      formatNumber: labels.formatNumber,
      formatTime: labels.formatTime ?? new TimeAxisFormat(span[1] - span[0]).format,
      rows: { places, label: (place) => laneAt.get(place) ?? "" },
      lines: () => [],
      shapes: () => layers,
    };
  }

  /** In the order of the states in the legend, those nobody described last. */
  private static layers(layout: TimelineLayout, looks: StateLooks): PlotTiles[] {
    const spans = layout.lanes.flat();
    const tiles = new Map<string, { look: StateLook; held: PlotTiles["tiles"][number][] }>();
    for (const look of looks.key(spans.map(({ state }) => state))) {
      tiles.set(TimelineDrawing.keyOf(look), { look, held: [] });
    }
    for (const { start, until, height, state } of spans) {
      const { held } = tiles.get(TimelineDrawing.keyOf(looks.of(state)))!;
      held.push({ x1: start, x2: until, y1: height - SPAN_HALF, y2: height + SPAN_HALF });
    }
    return [...tiles.values()]
      .filter(({ held }) => held.length > 0)
      .map(({ look, held }) => ({ ...look, minWidth: MIN_TILE_WIDTH, tiles: held }));
  }

  /** States that look alike share a layer. */
  private static keyOf({ paint, texture, isHollow }: StateLook): string {
    return `${paint} ${texture} ${isHollow === true}`;
  }
}
