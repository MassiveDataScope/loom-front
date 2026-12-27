import { describe, expect, it } from "vitest";
import { SeriesData } from "../../../src/charts/series-data";
import { JsonTable, type JsonColumn, type JsonRow } from "../../../src/data";

const tableOf = (columns: readonly JsonColumn[], rows: readonly JsonRow[]) => {
  const table = new JsonTable({ columns });
  table.open();
  table.append(rows);
  return table;
};
const NUMBERS: readonly JsonColumn[] = [
  { name: "x", type: "float64" },
  { name: "a", type: "float64" },
  { name: "b", type: "float64" },
];

describe("SeriesData", () => {
  it("answers nothing before the source has columns", () => {
    expect(SeriesData.read(new JsonTable({ columns: NUMBERS }), "x", ["a"])).toBeUndefined();
  });

  it("refuses a column the source does not have", () => {
    expect(() => SeriesData.read(tableOf(NUMBERS, []), "x", ["missing"])).toThrow(/missing/);
  });

  it("orders the rows by x and leaves out the rows with no x", () => {
    const data = SeriesData.read(
      tableOf(NUMBERS, [
        { x: 3, a: 30 },
        { x: 1, a: 10 },
        { x: null, a: 99 },
        { x: 2, a: null },
      ]),
      "x",
      ["a"],
    )!;

    expect(data.count).toBe(3);
    expect([0, 1, 2].map((position) => data.rowAt(position))).toEqual([1, 3, 0]);
    expect(data.pointsOf(0)).toEqual([
      { row: 1, x: 1, y: 10 },
      { row: 3, x: 2, y: null },
      { row: 0, x: 3, y: 30 },
    ]);
    expect(data.positionOfRow(0)).toBe(2);
    expect(data.positionOfRow(2)).toBe(-1);
    expect(data.xSpan).toEqual([1, 3]);
  });

  it("keeps the numbers it read when the source moves on, so a kept drawing can be drawn again", () => {
    const table = tableOf(NUMBERS, [{ x: 1, a: 10 }]);
    const data = SeriesData.read(table, "x", ["a"])!;

    table.reset();

    expect(data.pointsOf(0)).toEqual([{ row: 0, x: 1, y: 10 }]);
    expect(data.valueSpan([])).toEqual([9, 11]);
  });

  it("finds the position whose x is nearest", () => {
    const data = SeriesData.read(tableOf(NUMBERS, [{ x: 0 }, { x: 10 }, { x: 20 }]), "x", ["a"])!;

    expect([-5, 4, 6, 14, 99].map((x) => data.nearest(x))).toEqual([0, 0, 1, 1, 2]);
  });

  it("spans every series and the values asked to be included, never an empty span", () => {
    const data = SeriesData.read(tableOf(NUMBERS, [{ x: 0, a: 5, b: -2 }]), "x", ["a", "b"])!;
    const flat = SeriesData.read(tableOf(NUMBERS, [{ x: 0, a: 5 }]), "x", ["a"])!;

    expect(data.valueSpan([9])).toEqual([-2, 9]);
    expect(flat.valueSpan([])).toEqual([4, 6]);
  });

  it("reads a date or timestamp x as time", () => {
    const data = SeriesData.read(
      tableOf([{ name: "at", type: "date" }, ...NUMBERS], [{ at: "2026-01-02", a: 1 }]),
      "at",
      ["a"],
    )!;

    expect(data.isTime).toBe(true);
    expect(data.valueAt(0, 0)).toBe(1);
    expect(data.xAt(0)).toBe(Date.UTC(2026, 0, 2));
  });
});
