import type { BarModel } from "./bar-model.js";
import type { DrawingOptions } from "./drawing-options.js";
import type { PlotContent } from "./engine/canvas-plot.js";
import type { PlotBoxes } from "./engine/shape-painter.js";
import type { Span } from "./series-data.js";

/** `formatNumber` writes the value axis. */
export interface BarDrawingOptions extends Pick<DrawingOptions, "references" | "formatNumber"> {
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

  constructor(
    private readonly model: BarModel,
    { orientation, references, formatNumber }: BarDrawingOptions,
  ) {
    this.rules = references.map(({ value }) => value);
    // Read now, so that a drawing kept while the next rows load does not ask a source that has moved on.
    const names = model.categoryNames();
    this.isHorizontal = orientation === "horizontal";
    this.x = [-0.5, names.length - 0.5];
    this.y = model.valueSpan(this.rules);
    this.formatNumber = formatNumber;
    this.categories = { count: names.length, label: (place) => names[place] ?? "" };
  }

  lines(): readonly [] {
    return [];
  }

  shapes(): readonly PlotBoxes[] {
    return this.model.styles.map(({ paint, glyph }, index) => ({
      paint,
      hatch: glyph.hatch,
      boxes: this.model.boxesOf(index),
    }));
  }
}
