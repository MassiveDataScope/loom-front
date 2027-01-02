import { describe, expect, it } from "vitest";
import { ScatterModel } from "../../../src/charts/scatter-model";
import { ScatterRows } from "../../../src/charts/scatter-rows";
import { SeriesPalette } from "../../../src/charts/series-palette";
import { JsonTable, type JsonRow } from "../../../src/data";

const PIXELS = {
  x: (value: number) => value,
  y: (value: number) => value,
  xValueAt: (pixel: number) => pixel,
  width: 100,
};

const rowsOf = (rows: readonly JsonRow[], group?: string) => {
  const table = new JsonTable({
    columns: [
      { name: "x", type: "float64" },
      { name: "y", type: "float64" },
      { name: "kind", type: "utf8" },
    ],
  });
  table.open();
  table.append(rows);
  return ScatterRows.read(table, "x", "y", group)!;
};
const modelOf = (rows: ScatterRows) => {
  const styles = new SeriesPalette().styles(rows.series);
  return new ScatterModel(rows, styles, "y", 0);
};
const ROWS: readonly JsonRow[] = [
  { x: 50, y: 1, kind: "b" },
  { x: 10, y: 2, kind: "a" },
  { x: 30, y: null, kind: "a" },
  { x: 40, y: 4, kind: "a" },
  { x: 20, y: 5, kind: "b" },
];

describe("ScatterRows", () => {
  it("splits points by group, in the order of the rows, each along x, leaving out a missing y", () => {
    const rows = rowsOf(ROWS, "kind");

    expect(rows.series.map(({ label }) => label)).toEqual(["b", "a"]);
    expect(rows.groups.map((members) => members.map((position) => rows.data.rowAt(position)))).toEqual([
      [4, 0],
      [1, 3],
    ]);
  });

  it("is one group named after y without a group column", () => {
    expect(rowsOf(ROWS).series).toEqual([{ column: "y", label: "y" }]);
  });

  it("refuses a group column the source does not have", () => {
    expect(() => rowsOf(ROWS, "nope")).toThrow(RangeError);
  });
});

describe("ScatterModel", () => {
  it("picks the nearest point of any group, and nothing farther than 24 pixels", () => {
    const model = modelOf(rowsOf(ROWS, "kind"));

    expect(model.pick({ x: 39, y: 6 }, PIXELS)).toEqual({ series: 1, position: 1 });
    expect(model.pick({ x: 40, y: 29 }, PIXELS)).toBeUndefined();
    expect(model.pick({ x: 40, y: 27 }, PIXELS)).toEqual({ series: 1, position: 1 });
  });

  it("goes to the point of another group nearest along x", () => {
    const model = modelOf(rowsOf(ROWS, "kind"));

    expect(model.across({ series: 0, position: 1 }, 1)).toBe(1);
    expect(model.across({ series: 0, position: 0 }, 1)).toBe(0);
  });

  it("selects the row of the point, under the name of its group", () => {
    const model = modelOf(rowsOf(ROWS, "kind"));
    const selection = model.selectionOf({ series: 1, position: 1 });

    expect(selection).toEqual({ kind: "row", series: "a", row: 3 });
    expect(model.locate(selection)).toEqual({ series: 1, position: 1 });
    expect(model.locate({ kind: "row", series: "a", row: 0 })).toBeUndefined();
  });

  it("draws one point per cell, keeping the ends of both axes, each a point of a row", () => {
    const many = Array.from({ length: 2000 }, (_, index) => ({ x: index / 20, y: (index % 100) / 10, kind: "a" }));
    many.push({ x: 0.01, y: -50, kind: "a" }, { x: 0.02, y: 60, kind: "a" });
    const model = modelOf(rowsOf(many));

    const shown = model.shownPoints(0, [0, 100], [-50, 60], { width: 100, height: 100 }, 10);

    expect(shown.length).toBeLessThan(150);
    const keys = new Set(many.map(({ x, y }) => `${x} ${y}`));
    for (const point of shown) expect(keys.has(`${point.x} ${point.y}`)).toBe(true);
    expect(Math.min(...shown.map(({ y }) => y))).toBe(-50);
    expect(Math.max(...shown.map(({ y }) => y))).toBe(60);
    expect(Math.max(...shown.map(({ x }) => x))).toBe(99.95);
  });

  const pointsOf = (points: readonly (readonly [number, number])[]) =>
    modelOf(rowsOf(points.map(([x, y]) => ({ x, y, kind: "a" }))));
  const shownOf = (points: readonly (readonly [number, number])[], cell: number) =>
    pointsOf(points)
      .shownPoints(0, [0, 10], [0, 10], { width: 10, height: 10 }, cell)
      .map(({ x, y }) => [x, y]);

  it("draws the first point of each cell in order along x, then the ends it does not hold", () => {
    const points = [
      [6, 1],
      [1, 1],
      [2, 2],
      [7, 2],
      [3, 8],
    ] as const;

    expect(shownOf(points, 5)).toEqual([
      [1, 1],
      [3, 8],
      [6, 1],
      [7, 2],
    ]);
  });

  it("keeps the first and the last point along x, and the first of those tied at the lowest and highest y", () => {
    const points = [
      [1, 5],
      [2, 1],
      [3, 9],
      [4, 1],
      [5, 9],
      [6, 5],
    ] as const;

    expect(shownOf(points, 10)).toEqual([
      [1, 5],
      [6, 5],
      [2, 1],
      [3, 9],
    ]);
  });

  it("adds no end at the coordinates of a cell's point, and both of two ends that share coordinates", () => {
    expect(
      shownOf(
        [
          [1, 5],
          [1, 5],
        ],
        10,
      ),
    ).toEqual([[1, 5]]);
    expect(
      shownOf(
        [
          [1, 5],
          [6, 9],
          [6, 9],
        ],
        10,
      ),
    ).toEqual([
      [1, 5],
      [6, 9],
      [6, 9],
    ]);
  });
});
