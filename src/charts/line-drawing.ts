import type { SpanWindow } from "./chart-span.js";
import type { PlotContent } from "./engine/canvas-plot.js";
import { PointReduction } from "./point-reduction.js";
import type { ReferenceLine } from "./series.js";
import type { SeriesData } from "./series-data.js";
import type { SeriesStyle } from "./series-palette.js";
import { TimeAxisFormat } from "./time-axis-format.js";

export interface LineDrawingOptions {
  /** Whether each line is filled down to zero, as in an area chart. */
  readonly isFilled: boolean;
  readonly references: readonly ReferenceLine[];
  formatNumber(value: number): string;
  /** Absent for the format the span of x asks for. */
  readonly formatTime: ((value: Date) => string) | undefined;
  /** The stretch of x to draw; absent for all of it. */
  readonly span?: SpanWindow | undefined;
}

/** Series over a continuous x as the engine draws them: one line each. */
export class LineDrawing {
  static of(
    data: SeriesData,
    styles: readonly SeriesStyle[],
    { isFilled, references, formatNumber, formatTime, span }: LineDrawingOptions,
  ): PlotContent {
    const rules = references.map(({ value }) => value);
    const xSpan = span?.domain ?? data.xSpan;
    return {
      isTime: data.isTime,
      x: xSpan,
      y: data.valueSpan(isFilled ? [0, ...rules] : rules),
      rules,
      formatNumber,
      formatTime: TimeAxisFormat.of(xSpan, formatTime),
      lines: (width) => {
        const reduction = PointReduction.across(xSpan, width);
        return styles.map(({ paint, dash }, index) => ({
          paint,
          dash,
          isFilled,
          points: reduction.reduce(span?.cut(data.pointsOf(index), ["y"]) ?? data.pointsOf(index)),
        }));
      },
    };
  }
}
