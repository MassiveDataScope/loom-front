import type { ChartSpot } from "./chart-model.js";
import type { PlotScales } from "./engine/canvas-plot.js";

/** Pixels the detail box needs to be readable. */
const LEAST_ROOM = 128;

/** Where the detail of an element goes across the plot. */
export class DetailAnchor {
  /** Before the first drawing is measured nothing has a pixel: the box then sits at the start. */
  static readonly UNMEASURED = new DetailAnchor(0, "start");

  private constructor(
    /** In pixels from the left of the plot. */
    readonly left: number,
    /** Which side of `left` the box sits on. */
    readonly side: "start" | "end",
  ) {}

  /**
   * Towards the middle of the plot, from the edge of the element so as not to cover it; from its centre when its edge
   * leaves no room for the box.
   */
  static of({ x, halfWidth = 0 }: ChartSpot, scales: PlotScales): DetailAnchor {
    const centre = scales.x(x);
    const side = centre > scales.width / 2 ? "end" : "start";
    const edge = scales.x(side === "end" ? x - halfWidth : x + halfWidth);
    const room = side === "end" ? edge : scales.width - edge;
    return new DetailAnchor(room >= LEAST_ROOM ? edge : centre, side);
  }
}
