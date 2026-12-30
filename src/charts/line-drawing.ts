import type { DrawingOptions } from "./drawing-options.js";
import type { PlotLine } from "./engine/line-marks.js";
import { PointReduction } from "./point-reduction.js";
import type { SeriesData, Span } from "./series-data.js";
import type { SeriesStyle } from "./series-palette.js";
import { XDrawing } from "./x-drawing.js";

export interface LineDrawingOptions extends DrawingOptions {
  /** Whether each line is filled down to zero, as in an area chart. */
  readonly isFilled: boolean;
}

/** Series over a continuous x as the engine draws them: one line each. */
export class LineDrawing extends XDrawing {
  readonly y: Span;

  constructor(
    private readonly data: SeriesData,
    private readonly styles: readonly SeriesStyle[],
    private readonly options: LineDrawingOptions,
  ) {
    super(data, options);
    this.y = data.valueSpan(options.isFilled ? [0, ...this.rules] : this.rules);
  }

  lines(width: number): readonly PlotLine[] {
    const reduction = PointReduction.across(this.x, width);
    const { isFilled, span } = this.options;
    return this.styles.map(({ paint, dash }, index) => ({
      paint,
      dash,
      isFilled,
      points: reduction.reduce(span?.cut(this.data.pointsOf(index), ["y"]) ?? this.data.pointsOf(index)),
    }));
  }
}
