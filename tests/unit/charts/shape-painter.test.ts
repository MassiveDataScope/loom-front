import { describe, expect, it } from "vitest";
import { ShapePainter } from "../../../src/charts/engine/shape-painter";

const tiles = [{ x1: 10, x2: 10, y1: 0, y2: 20 }];
const layer = { paint: "red", texture: "solid", forcedTexture: "diagonal", tiles } as const;
const painter = (isForced: boolean) => {
  const look = { paint: "red", isForced, lineWidth: 2, isHorizontal: false, x: (value: number) => value };
  const scale = { map: (value: number | Date) => Number(value) };
  return new ShapePainter(look, { x: scale, y: scale });
};

describe("ShapePainter over tiles", () => {
  it("keeps a tile too short to see at its minimum width", () => {
    const [box] = painter(false).all("a", { ...layer, minWidth: 4 });

    expect(box).toMatchObject({ kind: "rect", x: 10, width: 4 });
  });

  it("fills a tile in colour, and cuts its texture into it in the colour of the ground where the layer has one", () => {
    const nodes = painter(false).all("a", { ...layer, texture: "diagonal", tiles: [{ x1: 0, x2: 30, y1: 0, y2: 20 }] });

    expect(nodes[0]).toMatchObject({ style: { fill: "red" } });
    expect(nodes[1]).toMatchObject({ kind: "rule", style: { stroke: "var(--nt-color-bg)" } });
  });

  it("outlines it under forced colours, with its texture in the one tone there is", () => {
    const nodes = painter(true).all("a", { ...layer, tiles: [{ x1: 0, x2: 30, y1: 0, y2: 20 }] });

    expect(nodes[0]).toMatchObject({ style: { fill: "none", stroke: "red" } });
    expect(nodes[1]).toMatchObject({ kind: "rule", style: { stroke: "red" } });
  });
});
