import { BarModels } from "./bar-models.js";
import type { BarLayout } from "./bar-stack.js";
import type { PlotContent } from "./engine/canvas-plot.js";
import { DEFAULT_CHART_LABELS } from "./labels.js";
import type { Glyph } from "./marks.js";
import type { ReferenceLine } from "./series.js";
import type { SeriesData } from "./series-data.js";
import type { SeriesStyle } from "./series-palette.js";

/** The style of a series of bars, told apart without colour by the texture of its boxes. */
export type BarStyle = SeriesStyle & { readonly glyph: Extract<Glyph, { readonly hatch: unknown }> };

export interface BarDrawingOptions {
  /** Rows that left the source before the first one it holds. */
  readonly firstRow: number;
  readonly layout: BarLayout;
  readonly orientation: "vertical" | "horizontal";
  readonly references: readonly ReferenceLine[];
  /** What writes the value axis. */
  formatNumber(value: number): string;
}

/** Bars as the engine draws them: one layer of boxes for each series, over categories one unit apart. */
export class BarDrawing {
  static of(
    data: SeriesData,
    styles: readonly BarStyle[],
    { firstRow, layout, orientation, references, formatNumber }: BarDrawingOptions,
  ): PlotContent {
    const rules = references.map(({ value }) => value);
    // Not the caller's labels: a new object on each render, they would have the drawing made again with every one.
    const geometry = BarModels.of(data, styles, firstRow, layout, DEFAULT_CHART_LABELS);
    // Read now, so that a drawing kept while the next rows load does not ask a source that has moved on.
    const names = Array.from({ length: data.count }, (_, position) => data.xText(position));
    return {
      isTime: false,
      isHorizontal: orientation === "horizontal",
      x: [-0.5, data.count - 0.5],
      y: geometry.valueSpan(rules),
      rules,
      formatNumber,
      categories: { count: data.count, label: (place) => names[place] ?? "" },
      lines: () => [],
      shapes: () =>
        styles.map(({ paint, glyph }, index) => ({ paint, hatch: glyph.hatch, boxes: geometry.boxesOf(index) })),
    };
  }
}
