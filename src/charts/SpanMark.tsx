import type { ChartSpan } from "./chart-span.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import styles from "./Chart.module.css";

/** The stretch being marked, over the drawing. */
export function SpanMark({ span, scales }: Readonly<{ span: ChartSpan | undefined; scales: PlotScales | undefined }>) {
  if (!span || !scales) return null;
  const left = scales.x(span.from);
  const box = { left, width: scales.x(span.to) - left };
  return <span aria-hidden="true" data-span-mark className={styles.spanMark} style={box} />;
}
