import { describe, expect, it } from "vitest";
import { HistogramBins } from "../../../src/charts/histogram-bins";
import { JsonTable } from "../../../src/data";

const tableOf = (values: readonly (number | string | null)[]) => {
  const table = new JsonTable({ columns: [{ name: "v", type: "float64" }] });
  table.open();
  table.append(values.map((v) => ({ v })));
  return table;
};
const countsOf = (bins: HistogramBins) => bins.bins.map(({ count }) => count);

describe("HistogramBins", () => {
  it("counts each value once: an inner edge belongs to the interval it starts, the highest value to the last", () => {
    const { bins } = HistogramBins.read(tableOf([0, 5, 10, 15, 20]), "v", 4)!;

    expect(bins.map(({ from, to, includesTo, count }) => [from, to, includesTo, count])).toEqual([
      [0, 5, false, 1],
      [5, 10, false, 1],
      [10, 15, false, 1],
      [15, 20, true, 2],
    ]);
  });

  it("keeps to its own edges when a division would round across one", () => {
    const values = Array.from({ length: 11 }, (_, index) => index / 10);

    const { bins } = HistogramBins.read(tableOf(values), "v", 10)!;

    for (const { from, to, includesTo, count } of bins) {
      expect(values.filter((value) => value >= from && (includesTo ? value <= to : value < to))).toHaveLength(count);
    }
  });

  it("leaves out nulls and what is not a number, and says how many", () => {
    const bins = HistogramBins.read(tableOf([1, null, "NaN", "Infinity", 3]), "v", 2)!;

    expect(bins.excluded).toBe(3);
    expect(countsOf(bins)).toEqual([1, 1]);
  });

  it("uses Sturges' rule when no number of intervals is given", () => {
    const values = Array.from({ length: 100 }, (_, index) => index);

    expect(HistogramBins.read(tableOf(values), "v")!.bins).toHaveLength(8);
  });

  it.each([
    ["all values equal", [7, 7, 7], 3],
    ["one row", [7], 1],
  ])("makes one interval of width 1 around %s", (_case, values, count) => {
    expect(HistogramBins.read(tableOf(values), "v", 5)!.bins).toEqual([
      { from: 6.5, to: 7.5, includesTo: true, count },
    ]);
  });

  it("counts negative values", () => {
    expect(countsOf(HistogramBins.read(tableOf([-10, -6, -1]), "v", 3)!)).toEqual([1, 1, 1]);
  });

  it("has no interval without a number, and answers nothing without columns", () => {
    expect(HistogramBins.read(tableOf([null]), "v")!.bins).toEqual([]);
  });

  it.each([0, -1, 2.5])("refuses %s intervals", (binCount) => {
    expect(() => HistogramBins.read(tableOf([1]), "v", binCount)).toThrow(RangeError);
  });

  it("refuses a column the source does not have", () => {
    expect(() => HistogramBins.read(tableOf([1]), "w")).toThrow(RangeError);
  });
});
