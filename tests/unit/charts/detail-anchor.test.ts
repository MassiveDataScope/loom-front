import { describe, expect, it } from "vitest";
import { DetailAnchor } from "../../../src/charts/detail-anchor";

/** A plot this wide whose values along x are its pixels. */
const scales = (width: number) => ({
  x: (value: number) => value,
  y: () => 0,
  xValueAt: (pixel: number) => pixel,
  width,
});

describe("DetailAnchor beside an element", () => {
  it.each([
    ["from its near edge when a box of half the plot fits there", 346, 200, 190],
    ["from its centre when such a box would stick out on the left", 346, 180, 180],
    ["from its centre when such a box would stick out on the right", 346, 165, 165],
    ["from its edge on a wide plot, where the box stops growing", 1000, 340, 350],
  ])("starts %s", (_case, width, x, left) => {
    expect(DetailAnchor.of({ x, halfWidth: 10, y: 0, paint: "", series: 0 }, scales(width)).left).toBe(left);
  });
});
