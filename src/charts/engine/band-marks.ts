import { areaY, createMark, lineY, type SceneNode } from "@tanstack/charts";
import type { Look } from "./look.js";

/** The ground between a minimum and a maximum, with its two edges. */
export interface PlotBand {
  readonly paint: string;
  /** In order of x. A null break the band. */
  readonly points: readonly { readonly x: number; readonly low: number | null; readonly high: number | null }[];
}

/** Of the fill under a line or between the edges of a band. */
export const AREA_OPACITY = 0.18;

export class BandMarks {
  /**
   * A band as its fill, its two edges, dashed so that they are not taken for series, and a stroke from minimum to
   * maximum where a position has no neighbour to make a band with. Forced colours have one tone: no fill then.
   *
   * @internal The engine's types stay out of the published ones.
   */
  static of({ points }: PlotBand, index: number, look: Look) {
    const drawn = points.map((point) => ({ x: look.x(point.x), low: point.low, high: point.high }));
    const alone = points.filter(
      (point, at) =>
        point.low !== null && (points[at - 1]?.low ?? null) === null && (points[at + 1]?.low ?? null) === null,
    );
    const edge = (end: "low" | "high") =>
      lineY(drawn, {
        id: `band-${end}-${index}`,
        x: "x",
        y: end,
        stroke: look.paint,
        strokeWidth: 1,
        strokeDasharray: "6 3",
      });
    const fill = look.isForced
      ? []
      : [
          areaY(drawn, {
            id: `band-${index}`,
            x: "x",
            y1: "low",
            y2: "high",
            fill: look.paint,
            fillOpacity: AREA_OPACITY,
          }),
        ];
    const whiskers = createMark(() => ({
      id: `band-alone-${index}`,
      channels: {},
      render: ({ scales }) => ({
        nodes: alone.map((point, at): SceneNode => {
          const x = scales.x!.map(look.x(point.x));
          const [y1, y2] = [scales.y!.map(point.low), scales.y!.map(point.high)];
          const style = { stroke: look.paint, strokeWidth: look.lineWidth };
          return { kind: "rule", key: `band-alone-${index}-${at}`, x1: x, y1, x2: x, y2, style };
        }),
      }),
    }));
    return [...fill, edge("low"), edge("high"), whiskers];
  }
}
