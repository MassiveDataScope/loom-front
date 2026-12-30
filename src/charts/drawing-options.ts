import type { SpanWindow } from "./chart-span.js";
import type { ReferenceLine } from "./series.js";

/** What a drawing over a continuous x is told beside its rows. */
export interface DrawingOptions {
  readonly references: readonly ReferenceLine[];
  formatNumber(value: number): string;
  /** Absent for the format the span of x asks for. */
  readonly formatTime: ((value: Date) => string) | undefined;
  /** The stretch of x to draw; absent for all of it. */
  readonly span?: SpanWindow | undefined;
}
