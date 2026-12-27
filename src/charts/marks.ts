import type { TileLook } from "./textures.js";

/** The outlines that tell points apart without colour, in the order series take them. */
export const POINT_SHAPES = [
  "circle",
  "square",
  "triangle",
  "diamond",
  "triangle-down",
  "plus",
  "cross",
  "hexagon",
] as const;
export type PointShape = (typeof POINT_SHAPES)[number];

export type Vertex = readonly [number, number];
export type Segment = readonly [Vertex, Vertex];

/** Pixels a tile keeps across however short it is, to be seen and pointed at. */
export const MIN_TILE_WIDTH = 4;

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * How a series looks besides its colour when it is not a line: the texture of a bar, the shape of a point or the two
 * edges of a band.
 */
export type Glyph =
  { readonly hatch: number } | { readonly shape: PointShape } | { readonly isBand: true } | { readonly tile: TileLook };

/** Corners on a circle of radius 1, as turns from the top; a plus and a cross reach in between their arms. */
export class Outline {
  /** The closed outline of a shape around a centre, sized to read as large as a circle of `radius`. */
  static of(shape: PointShape, [x, y]: Vertex, radius: number): Vertex[] {
    const reach = shape === "circle" ? radius : radius * 1.25;
    return OUTLINES[shape].map(([dx, dy]) => [x + dx * reach, y + dy * reach]);
  }

  static regular(corners: number, turn = 0): Vertex[] {
    return Array.from({ length: corners }, (_, corner) => Outline.at(turn + corner / corners, 1));
  }

  static star(arms: number, turn: number): Vertex[] {
    return Array.from({ length: arms * 4 }, (_, step) => {
      const arm = Math.floor(step / 4);
      const [offset, reach] = [
        [-0.06, 1.2],
        [0.06, 1.2],
        [0.09, 0.45],
        [0.16, 0.45],
      ][step % 4]!;
      return Outline.at(turn + arm / arms + offset!, reach!);
    });
  }

  private static at(turn: number, radius: number): Vertex {
    const angle = turn * 2 * Math.PI;
    return [radius * Math.sin(angle), -radius * Math.cos(angle)];
  }
}

const OUTLINES: Readonly<Record<PointShape, readonly Vertex[]>> = {
  circle: Outline.regular(16),
  square: Outline.regular(4, 1 / 8),
  triangle: Outline.regular(3),
  diamond: Outline.regular(4),
  "triangle-down": Outline.regular(3, 1 / 2),
  plus: Outline.star(4, 0),
  cross: Outline.star(4, 1 / 8),
  hexagon: Outline.regular(6),
};

/** Line directions as `a·x + b·y = c`, and how far apart. */
interface Texture {
  readonly slopes: readonly Vertex[];
  readonly gap: number;
}

/** The textures that tell bars apart without colour, the first one plain. */
export class Hatch {
  private static readonly TEXTURES: readonly Texture[] = [
    { slopes: [], gap: 0 },
    { slopes: [[1, 1]], gap: 8 },
    { slopes: [[1, -1]], gap: 8 },
    { slopes: [[0, 1]], gap: 6 },
    { slopes: [[1, 0]], gap: 6 },
    { slopes: [[1, 1]], gap: 4 },
    { slopes: [[1, -1]], gap: 4 },
    {
      slopes: [
        [1, 1],
        [1, -1],
      ],
      gap: 8,
    },
  ];

  /** The lines of a texture that fall inside a box, already cut to it. */
  static linesIn(hatch: number, box: Box): Segment[] {
    const { slopes, gap } = Hatch.TEXTURES[hatch % Hatch.TEXTURES.length]!;
    return slopes.flatMap((slope) => Hatch.parallel(slope, gap, box));
  }

  private static parallel([a, b]: Vertex, gap: number, { x, y, width, height }: Box): Segment[] {
    const [left, right, top, bottom] = [x, x + width, y, y + height];
    const reaches = [a * left + b * top, a * right + b * top, a * left + b * bottom, a * right + b * bottom];
    const segments: Segment[] = [];
    const last = Math.max(...reaches);
    for (let c = (Math.floor(Math.min(...reaches) / gap) + 1) * gap; c < last; c += gap) {
      if (b === 0) {
        segments.push([
          [c / a, top],
          [c / a, bottom],
        ]);
      } else if (a === 0) {
        segments.push([
          [left, c / b],
          [right, c / b],
        ]);
      } else {
        // Where the line is within the box's height.
        const [one, other] = [(c - b * top) / a, (c - b * bottom) / a];
        const from = Math.max(left, Math.min(one, other));
        const to = Math.min(right, Math.max(one, other));
        if (from < to) {
          segments.push([
            [from, (c - a * from) / b],
            [to, (c - a * to) / b],
          ]);
        }
      }
    }
    return segments;
  }
}
