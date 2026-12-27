import { createMark, type SceneNode } from "@tanstack/charts";
import { Hatch, Outline, type Box, type PointShape } from "../marks.js";
import { TextureInk, type Texture } from "../textures.js";
import type { Look } from "./look.js";

/** Bars, each over a span of x, from zero or from where it says. */
export interface PlotBoxes {
  readonly paint: string;
  readonly hatch: number;
  readonly boxes: readonly { readonly x1: number; readonly x2: number; readonly from?: number; readonly y: number }[];
}

export interface PlotPoints {
  readonly paint: string;
  readonly shape: PointShape;
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

/** Rectangles between two values of each axis, all of one look. */
export interface PlotTiles {
  readonly paint: string;
  readonly texture: Texture;
  /** The texture under forced colours, where one tone has to tell every layer apart. */
  readonly forcedTexture: Texture;
  /** Whether it is an outline with no fill in any mode. */
  readonly isHollow?: boolean;
  /** Pixels a tile keeps across however close its two ends are. */
  readonly minWidth?: number;
  readonly tiles: readonly { readonly x1: number; readonly x2: number; readonly y1: number; readonly y2: number }[];
}

export type PlotShapes = PlotBoxes | PlotPoints | PlotTiles;

/** Draws one series' bars or points as scene nodes. */
export class ShapePainter {
  constructor(
    private readonly paint: string,
    private readonly isForced: boolean,
    private readonly lineWidth: number,
    private readonly isHorizontal: boolean,
    /** Where a value of each axis falls, in pixels from the left and from the top. */
    private readonly at: (x: number, y: number) => readonly [number, number],
  ) {}

  /**
   * One bar with its texture. Under forced colours only the plain one is filled; the others are outlined.
   *
   * @internal The engine's types stay out of the published ones.
   */
  bar(key: string, shape: PlotBoxes["boxes"][number], hatch: number): SceneNode[] {
    const box = this.boxOf(shape);
    const isHollow = this.isForced && hatch > 0;
    const style = isHollow ? { fill: "none", stroke: this.paint, strokeWidth: 1 } : { fill: this.paint };
    const ink = { stroke: this.isForced ? this.paint : "var(--nt-color-bg)", strokeWidth: 1.5 };
    return [
      { kind: "rect", key, ...box, style },
      ...Hatch.linesIn(hatch, box).map(([[fromX, fromY], [endX, endY]], line): SceneNode => {
        return { kind: "rule", key: `${key}-${line}`, x1: fromX, y1: fromY, x2: endX, y2: endY, style: ink };
      }),
    ];
  }

  /** A pixel short of its neighbours, beside it and under it, while it is large enough to spare it. */
  private boxOf({ x1, x2, from = 0, y }: PlotBoxes["boxes"][number]): Box {
    const [one, other] = [this.at(x1, from), this.at(x2, y)];
    const box = {
      x: Math.min(one[0], other[0]),
      y: Math.min(one[1], other[1]),
      width: Math.abs(other[0] - one[0]),
      height: Math.abs(other[1] - one[1]),
    };
    const [along, up] = this.isHorizontal ? (["height", "width"] as const) : (["width", "height"] as const);
    if (box[along] > 4) box[along] -= 1;
    if (from !== 0 && box[up] > 2) {
      box[up] -= 1;
      if (this.isHorizontal) box.x += 1;
    }
    return box;
  }

  /** @internal */
  point(key: string, shape: PointShape, { x, y }: PlotPoints["points"][number]): SceneNode {
    const centre = this.at(x, y);
    const radius = this.lineWidth * 2;
    const style = { fill: this.paint };
    return shape === "circle"
      ? { kind: "dot", key, x: centre[0], y: centre[1], radius, style }
      : { kind: "area", key, points: Outline.of(shape, centre, radius), style };
  }

  /** @internal */
  all(id: string, shape: PlotShapes): SceneNode[] {
    if ("boxes" in shape) return shape.boxes.flatMap((box, at) => this.bar(`${id}-${at}`, box, shape.hatch));
    if ("tiles" in shape) return shape.tiles.flatMap((tile, at) => this.tile(`${id}-${at}`, tile, shape));
    return shape.points.map((point, at) => this.point(`${id}-${at}`, shape.shape, point));
  }

  /**
   * One rectangle with its texture: cut into its fill in the colour of the ground, or drawn in its own colour when it
   * has none. Forced colours have one tone, so there only the plain one is filled.
   */
  private tile(key: string, { x1, x2, y1, y2 }: PlotTiles["tiles"][number], layer: PlotTiles): SceneNode[] {
    const box = this.tileBox(this.at(x1, y1), this.at(x2, y2), layer.minWidth ?? 0);
    const texture = this.isForced ? layer.forcedTexture : layer.texture;
    const isFilled = this.isForced ? texture === "solid" : layer.isHollow !== true;
    const style = isFilled ? { fill: this.paint } : { fill: "none", stroke: this.paint, strokeWidth: 1 };
    const stroke = isFilled ? "var(--nt-color-bg)" : this.paint;
    const ink = { stroke, strokeWidth: 1.5 };
    return [
      { kind: "rect", key, ...box, style },
      ...TextureInk.linesIn(texture, box).map(([[fromX, fromY], [endX, endY]], line): SceneNode => {
        return { kind: "rule", key: `${key}-${line}`, x1: fromX, y1: fromY, x2: endX, y2: endY, style: ink };
      }),
      ...TextureInk.dotsIn(texture, box).map((dot, at): SceneNode => {
        return { kind: "rect", key: `${key}-dot-${at}`, ...dot, style: { fill: stroke } };
      }),
    ];
  }

  /** A pixel short of its neighbours, while it is large enough to spare it. */
  private tileBox(one: readonly [number, number], other: readonly [number, number], minWidth: number): Box {
    const box = {
      x: Math.min(one[0], other[0]),
      y: Math.min(one[1], other[1]),
      width: Math.abs(other[0] - one[0]),
      height: Math.abs(other[1] - one[1]),
    };
    if (box.width > 4) box.width -= 1;
    if (box.height > 4) box.height -= 1;
    box.width = Math.max(box.width, minWidth);
    return box;
  }
}

/** Bars, points or tiles as a mark of their own: the engine has no textures and draws every point round. */
export class ShapeMarks {
  /** @internal */
  static of(shape: PlotShapes, index: number, look: Look) {
    const id = `shapes-${index}`;
    return createMark(() => ({
      id,
      channels: {},
      render: ({ scales }) => {
        const at = (x: number, y: number): readonly [number, number] => {
          const along = look.x(x);
          return look.isHorizontal
            ? [scales.x!.map(y), scales.y!.map(along)]
            : [scales.x!.map(along), scales.y!.map(y)];
        };
        const painter = new ShapePainter(look.paint, look.isForced, look.lineWidth, look.isHorizontal, at);
        return { nodes: painter.all(id, shape) };
      },
    }));
  }
}
