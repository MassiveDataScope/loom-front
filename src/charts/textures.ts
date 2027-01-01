import { hatchLinesIn, type Box, type Segment } from "./marks.js";

/** What is drawn inside a box so that it is told apart without colour. */
export type Texture = "solid" | "outline" | "diagonal" | "dense" | "crossed" | "dots" | "dash";

/** How a rectangle is painted, and the texture that stands for it where there is one tone. */
export interface TileLook {
  readonly paint: string;
  readonly texture: Texture;
  /** The texture under forced colours, where one tone has to tell every layer apart. */
  readonly forcedTexture: Texture;
  /** Whether it is an outline with no fill in any mode. */
  readonly isHollow?: boolean;
}

/** Side of a dot, and how far apart dots are. */
const DOT = { size: 2, gap: 5 } as const;

/** The strokes of a texture, already cut to its box. */
export function textureLinesIn(texture: Texture, box: Box): Segment[] {
  if (texture === "diagonal") return hatchLinesIn(1, box);
  if (texture === "dense") return hatchLinesIn(5, box);
  if (texture === "crossed") return [...hatchLinesIn(5, box), ...hatchLinesIn(6, box)];
  if (texture !== "dash") return [];
  const [middle, from] = [box.y + box.height / 2, box.x + box.width / 4];
  return [
    [
      [from, middle],
      [from + box.width / 2, middle],
    ],
  ];
}

/** The dots of a texture, inside its box. */
export function textureDotsIn(texture: Texture, { x, y, width, height }: Box): Box[] {
  if (texture !== "dots") return [];
  const places = (length: number) =>
    Array.from({ length: Math.floor(length / DOT.gap) }, (_, at) => (at + 0.5) * DOT.gap - DOT.size / 2);
  return places(width).flatMap((dx) =>
    places(height).map((dy) => ({ x: x + dx, y: y + dy, width: DOT.size, height: DOT.size })),
  );
}
