import { Hatch, type Box, type Segment } from "./marks.js";

/** What is drawn inside a box so that it is told apart without colour. */
export type Texture = "solid" | "outline" | "diagonal" | "dense" | "crossed" | "dots" | "dash";

/** How a rectangle is painted, and the texture that stands for it where there is one tone. */
export interface TileLook {
  readonly paint: string;
  readonly texture: Texture;
  readonly forcedTexture: Texture;
  readonly isHollow?: boolean;
}

/** Side of a dot, and how far apart dots are. */
const DOT = { size: 2, gap: 5 } as const;

/** The strokes and dots of a texture, already cut to its box. */
export class TextureInk {
  static linesIn(texture: Texture, box: Box): Segment[] {
    if (texture === "diagonal") return Hatch.linesIn(1, box);
    if (texture === "dense") return Hatch.linesIn(5, box);
    if (texture === "crossed") return [...Hatch.linesIn(5, box), ...Hatch.linesIn(6, box)];
    if (texture !== "dash") return [];
    const [middle, from] = [box.y + box.height / 2, box.x + box.width / 4];
    return [
      [
        [from, middle],
        [from + box.width / 2, middle],
      ],
    ];
  }

  static dotsIn(texture: Texture, { x, y, width, height }: Box): Box[] {
    if (texture !== "dots") return [];
    const places = (length: number) =>
      Array.from({ length: Math.floor(length / DOT.gap) }, (_, at) => (at + 0.5) * DOT.gap - DOT.size / 2);
    return places(width).flatMap((dx) =>
      places(height).map((dy) => ({ x: x + dx, y: y + dy, width: DOT.size, height: DOT.size })),
    );
  }
}
