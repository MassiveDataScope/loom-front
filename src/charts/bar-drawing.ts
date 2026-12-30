import type { BarModel } from "./bar-model.js";
import type { BarSeries } from "./bar-series.js";
import type { BarLayout } from "./bar-stack.js";
import type { DrawingOptions } from "./drawing-options.js";
import type { PlotContent } from "./engine/canvas-plot.js";
import type { PlotBoxes } from "./engine/shape-painter.js";
import { DEFAULT_CHART_LABELS } from "./labels.js";
import type { Glyph } from "./marks.js";
import type { Span } from "./series-data.js";
import type { SeriesStyle } from "./series-palette.js";

/** The style of a series of bars, told apart without colour by the texture of its boxes. */
export type BarStyle = SeriesStyle & { readonly glyph: Extract<Glyph, { readonly hatch: unknown }> };

/** `formatNumber` writes the value axis. */
export interface BarDrawingOptions extends Pick<DrawingOptions, "references" | "formatNumber"> {
  readonly layout: BarLayout;
  readonly orientation: "vertical" | "horizontal";
}

/** Bars as the engine draws them: one layer of boxes for each series, over categories one unit apart. */
export class BarDrawing implements PlotContent {
  readonly isTime = false;
  readonly isHorizontal: boolean;
  readonly x: Span;
  readonly y: Span;
  readonly rules: readonly number[];
  readonly formatNumber: (value: number) => string;
  readonly categories: NonNullable<PlotContent["categories"]>;
  private readonly styles: readonly BarStyle[];
  private readonly geometry: BarModel;

  constructor(series: BarSeries<BarStyle>, { layout, orientation, references, formatNumber }: BarDrawingOptions) {
    const { data } = series;
    this.styles = series.styles;
    this.rules = references.map(({ value }) => value);
    // Not the caller's labels: a new object on each render, they would have the drawing made again with every one.
    this.geometry = series.modelFor(layout, DEFAULT_CHART_LABELS);
    // Read now, so that a drawing kept while the next rows load does not ask a source that has moved on.
    const names = Array.from({ length: data.count }, (_, position) => data.xText(position));
    this.isHorizontal = orientation === "horizontal";
    this.x = [-0.5, data.count - 0.5];
    this.y = this.geometry.valueSpan(this.rules);
    this.formatNumber = formatNumber;
    this.categories = { count: data.count, label: (place) => names[place] ?? "" };
  }

  lines(): readonly [] {
    return [];
  }

  shapes(): readonly PlotBoxes[] {
    return this.styles.map(({ paint, glyph }, index) => ({
      paint,
      hatch: glyph.hatch,
      boxes: this.geometry.boxesOf(index),
    }));
  }
}
