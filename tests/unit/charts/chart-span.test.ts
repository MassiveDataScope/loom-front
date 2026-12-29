import { describe, expect, it } from "vitest";
import { SpanWindow } from "../../../src/charts/chart-span";

/** Points written as pairs of x and y, and what a span makes of their line. */
class Line {
  static point(x: number, y: number | null) {
    return { row: x, x, y };
  }

  static cut(from: number, to: number, ...points: { readonly row: number; readonly x: number; y: number | null }[]) {
    const cut = SpanWindow.of(from, to).cut(points, ["y"]);
    return cut.map(({ x, y }) => [x, y]);
  }
}

describe("SpanWindow", () => {
  it.each([
    [5, 5],
    [6, 5],
    [Number.NaN, 5],
    [0, Number.POSITIVE_INFINITY],
    [Number.NEGATIVE_INFINITY, 0],
  ])("refuses the span from %s to %s, saying why", (from, to) => {
    expect(() => SpanWindow.of(from, to)).toThrow(RangeError);
    expect(() => SpanWindow.of(from, to)).toThrow(/two finite ends/);
  });

  it("holds its ends", () => {
    const span = SpanWindow.of(1, 3);

    expect([0, 1, 2, 3, 4].map((x) => span.holds(x))).toEqual([false, true, true, true, false]);
  });

  it("cuts a line that crosses an edge at the edge", () => {
    expect(Line.cut(5, 25, Line.point(0, 0), Line.point(10, 100), Line.point(20, 200), Line.point(30, 400))).toEqual([
      [5, 50],
      [10, 100],
      [20, 200],
      [25, 300],
    ]);
  });

  it("cuts a line at both edges when the two points it joins are outside", () => {
    expect(Line.cut(2, 8, Line.point(0, 0), Line.point(10, 100))).toEqual([
      [2, 20],
      [8, 80],
    ]);
  });

  it("adds nothing where a point already sits on the edge", () => {
    expect(Line.cut(0, 10, Line.point(-10, 1), Line.point(0, 2), Line.point(10, 3), Line.point(20, 4))).toEqual([
      [0, 2],
      [10, 3],
    ]);
  });

  it("crosses no edge over a gap", () => {
    expect(Line.cut(5, 25, Line.point(0, null), Line.point(10, 1), Line.point(20, 2), Line.point(30, null))).toEqual([
      [10, 1],
      [20, 2],
    ]);
    expect(Line.cut(5, 25, Line.point(0, 1), Line.point(10, null), Line.point(20, null), Line.point(30, 2))).toEqual([
      [10, null],
      [20, null],
    ]);
    expect(Line.cut(2, 8, Line.point(0, null), Line.point(10, 100))).toEqual([]);
  });

  it("draws nothing of rows all on one side", () => {
    expect(Line.cut(100, 200, Line.point(0, 1), Line.point(10, 2))).toEqual([]);
    expect(Line.cut(-200, -100, Line.point(0, 1), Line.point(10, 2))).toEqual([]);
    expect(Line.cut(0, 1)).toEqual([]);
  });
});
