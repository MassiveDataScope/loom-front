import type { PlotContent } from "./engine/canvas-plot.js";
import type { PlotTiles } from "./engine/shape-painter.js";
import type { ChartLabels } from "./labels.js";
import { MIN_TILE_WIDTH } from "./marks.js";
import type { Span } from "./series-data.js";
import type { StateLook, StateLooks } from "./state-looks.js";
import { TimeAxisFormat } from "./time-axis-format.js";
import type { TimelineLayout } from "./timeline-layout.js";
import { SPAN_HALF } from "./timeline-model.js";
import type { TimelineRows } from "./timeline-rows.js";

/** A timeline as the engine draws it: one layer of tiles for each state there is, and a rule between lanes. */
export class TimelineDrawing implements PlotContent {
  readonly isTime: boolean;
  readonly x: Span;
  readonly y: Span;
  readonly rules: readonly number[];
  readonly formatNumber: (value: number) => string;
  readonly formatTime: (value: Date) => string;
  readonly rows: NonNullable<PlotContent["rows"]>;
  private readonly layers: readonly PlotTiles[];

  constructor(
    rows: TimelineRows,
    layout: TimelineLayout,
    looks: StateLooks,
    { formatNumber, formatTime }: Pick<ChartLabels, "formatNumber" | "formatTime">,
  ) {
    const names = [...rows.lanes.names];
    const [first, last] = layout.extent;
    // One instant alone is given a second on each side.
    const margin = first === last ? 1000 : 0;
    this.x = [first - margin, last + margin];
    const places = layout.bands.map(([top, count]) => top + (count - 1) / 2);
    const laneAt = new Map(places.map((place, lane) => [place, names[lane]!]));
    this.layers = TimelineDrawing.layersOf(layout, looks);
    this.isTime = rows.isTime;
    this.y = [-0.5, layout.heights - 0.5];
    this.rules = layout.bands.slice(1).map(([top]) => top - 0.5);
    this.formatNumber = formatNumber;
    this.formatTime = TimeAxisFormat.of(this.x, formatTime);
    this.rows = { places, label: (place) => laneAt.get(place) ?? "" };
  }

  lines(): readonly [] {
    return [];
  }

  shapes(): readonly PlotTiles[] {
    return this.layers;
  }

  /** In the order of the states in the legend, those nobody described last. */
  private static layersOf(layout: TimelineLayout, looks: StateLooks): PlotTiles[] {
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
