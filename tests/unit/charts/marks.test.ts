import { describe, expect, it } from "vitest";
import { hatchLinesIn, outlineOf, POINT_SHAPES } from "../../../src/charts/marks";

const BOX = { x: 10, y: 20, width: 30, height: 40 };

describe("chart marks", () => {
  it("gives each shape an outline of its own", () => {
    const outlines = POINT_SHAPES.map((shape) => JSON.stringify(outlineOf(shape, [0, 0], 4)));

    expect(new Set(outlines).size).toBe(POINT_SHAPES.length);
  });

  it("leaves the first bar plain and textures the others differently, inside the box", () => {
    expect(hatchLinesIn(0, BOX)).toEqual([]);
    const textures = [1, 2, 3, 4, 5, 6, 7].map((hatch) => hatchLinesIn(hatch, BOX));

    expect(new Set(textures.map((texture) => JSON.stringify(texture))).size).toBe(7);
    for (const [x, y] of textures.flat(2)) {
      expect(x >= 10 && x <= 40 && y >= 20 && y <= 60).toBe(true);
    }
  });
});
