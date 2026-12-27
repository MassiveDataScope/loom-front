import type { ChartSpot } from "./chart-model.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import { MIN_TILE_WIDTH } from "./marks.js";
import styles from "./Chart.module.css";

export interface SpotMarkerProps {
  /** `focus`, `active` or `selected`. */
  readonly kind: string;
  readonly spot: ChartSpot;
  readonly scales: PlotScales;
}

/** The mark over an element: a ring at its point, or a frame around the area it takes. */
export function SpotMarker({ kind, spot, scales }: Readonly<SpotMarkerProps>) {
  const { x, y, area, paint } = spot;
  if (y === null) return null;
  const common = { "aria-hidden": true, "data-marker": kind, className: styles.marker };
  if (area) {
    const [left, top] = [scales.x(area.x1), scales.y(area.y1)];
    const width = Math.max(MIN_TILE_WIDTH, scales.x(area.x2) - left);
    const box = { left, top, width, height: scales.y(area.y2) - top };
    return <span {...common} data-shape="box" style={box} />;
  }
  const [left, top] = scales.horizontal ? [scales.y(y), scales.x(x)] : [scales.x(x), scales.y(y)];
  return <span {...common} style={{ left, top, background: paint }} />;
}
