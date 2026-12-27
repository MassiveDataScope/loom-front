import { areaY, dot, lineY } from "@tanstack/charts";
import type { SeriesPoint } from "../point-reduction.js";
import { AREA_OPACITY } from "./band-marks.js";
import type { Look } from "./look.js";

export interface PlotLine {
  /** A CSS colour, custom properties included. */
  readonly paint: string;
  /** An SVG dash pattern; empty for a solid line. */
  readonly dash: string;
  /** In order of x. A null `y` breaks the line. */
  readonly points: readonly SeriesPoint[];
  /** Whether the ground between the line and zero is painted too. */
  readonly isFilled?: boolean;
}

export class LineMarks {
  /**
   * A line, the ground under it when it is filled, and a dot for each value with no neighbour to make a segment with.
   * Forced colours have one tone: no ground then.
   *
   * @internal The engine's types stay out of the published ones.
   */
  static of({ points, dash, isFilled }: PlotLine, index: number, look: Look) {
    const drawn = points.map((point) => ({ x: look.x(point.x), y: point.y }));
    // A value with a gap on both sides has no segment: a dot keeps it in sight.
    const alone = drawn.filter(
      (point, at) => point.y !== null && (drawn[at - 1]?.y ?? null) === null && (drawn[at + 1]?.y ?? null) === null,
    );
    // Forced colours have one tone: areas would hide each other.
    const area =
      isFilled && !look.isForced
        ? [areaY(drawn, { id: `area-${index}`, x: "x", y: "y", fill: look.paint, fillOpacity: AREA_OPACITY })]
        : [];
    return [
      ...area,
      lineY(drawn, {
        id: `line-${index}`,
        x: "x",
        y: "y",
        stroke: look.paint,
        strokeWidth: look.lineWidth,
        ...(dash && { strokeDasharray: dash }),
        lineCap: "butt",
      }),
      dot(alone, { id: `alone-${index}`, x: "x", y: "y", r: look.lineWidth * 1.5, fill: look.paint }),
    ];
  }
}
