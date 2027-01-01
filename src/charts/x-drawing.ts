import type { SpanWindow } from "./chart-span.js";
import type { PlotContent } from "./engine/canvas-plot.js";
import type { PlotLine } from "./engine/line-marks.js";
import type { ReferenceLine } from "./series.js";
import type { SeriesData, Span } from "./series-data.js";
import { TimeAxisFormat } from "./time-axis-format.js";

/** What a drawing over a continuous x is told beside its rows. */
export interface DrawingOptions {
  readonly references: readonly ReferenceLine[];
  formatNumber(value: number): string;
  /** Absent for the format the span of x asks for. */
  readonly formatTime: ((value: Date) => string) | undefined;
  /** The stretch of x to draw; absent for all of it. */
  readonly span?: SpanWindow | undefined;
}

/** A drawing over a continuous x: its axis and its references. What it draws of y is its own. */
export abstract class XDrawing implements PlotContent {
  readonly isTime: boolean;
  readonly x: Span;
  readonly rules: readonly number[];
  readonly formatNumber: (value: number) => string;
  readonly formatTime: (value: Date) => string;
  abstract readonly y: Span;

  constructor(data: SeriesData, { references, formatNumber, formatTime, span }: DrawingOptions) {
    this.isTime = data.isTime;
    this.x = span?.domain ?? data.xSpan;
    this.rules = references.map(({ value }) => value);
    this.formatNumber = formatNumber;
    this.formatTime = TimeAxisFormat.of(this.x, formatTime);
  }

  abstract lines(width: number): readonly PlotLine[];
}
