import type { ChartSpot } from "./chart-model.js";
import type { PlotScales } from "./engine/canvas-plot.js";

/**
 * Pixels the widest detail box takes beside its anchor on a wide plot: 18rem and its gap. On a narrow one the styles
 * keep box and gap within half the plot.
 */
const WIDEST_BOX = 300;

/** Where the detail of an element goes across the plot. */
export class DetailAnchor {
  /** Before the first drawing is measured nothing has a pixel: the box then sits at the start. */
  static readonly UNMEASURED = new DetailAnchor(0, "start");

  private constructor(
    /** In pixels from the left of the plot. */
    readonly left: number,
    /** Which side of `left` the box sits on. */
    readonly side: "start" | "end",
    /** In pixels from the top of the plot; at the top when absent. */
    readonly top?: number,
    /** Whether the box ends at `top` instead of starting there. */
    readonly isAbove?: boolean,
  ) {}

  static of(spot: ChartSpot, scales: PlotScales): DetailAnchor {
    if (spot.area) return DetailAnchor.clearOfArea(spot.x, spot.area, scales);
    return scales.horizontal
      ? DetailAnchor.clearOfRow(spot, scales, scales.horizontal.height)
      : DetailAnchor.clearOfColumn(spot, scales);
  }

  /**
   * Towards the middle of the plot, from the edge of the element so as not to cover it; from its centre, which leaves
   * at least half the plot, when the widest box would not fit from the edge.
   */
  private static clearOfColumn({ x, halfWidth = 0 }: ChartSpot, scales: PlotScales): DetailAnchor {
    const centre = scales.x(x);
    const side = centre > scales.width / 2 ? "end" : "start";
    const edge = scales.x(side === "end" ? x - halfWidth : x + halfWidth);
    const room = side === "end" ? edge : scales.width - edge;
    return new DetailAnchor(room >= Math.min(scales.width / 2, WIDEST_BOX) ? edge : centre, side);
  }

  /** Below the area, or above it in the lower half, from its x towards the middle. */
  private static clearOfArea(x: number, { y1, y2, isLow }: NonNullable<ChartSpot["area"]>, scales: PlotScales) {
    const left = scales.x(x);
    return new DetailAnchor(left, left > scales.width / 2 ? "end" : "start", scales.y(isLow ? y1 : y2), isLow);
  }

  /** For bars that run across: at the far end, below the row of the element, or above it in the lower half. */
  private static clearOfRow({ x, halfWidth = 0 }: ChartSpot, scales: PlotScales, height: number): DetailAnchor {
    const isAbove = scales.x(x) > height / 2;
    return new DetailAnchor(scales.width, "end", scales.x(isAbove ? x - halfWidth : x + halfWidth), isAbove);
  }
}
