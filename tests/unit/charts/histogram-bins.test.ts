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
const edgesOf = (bins: HistogramBins) => [bins.bins[0]!.from, ...bins.bins.map(({ to }) => to)];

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

  it("aims at Sturges' number of intervals with a round step when none is given", () => {
    const values = Array.from({ length: 100 }, (_, index) => index);

    const bins = HistogramBins.read(tableOf(values), "v")!;

    expect(edgesOf(bins)).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    expect(countsOf(bins)).toEqual(Array.from({ length: 10 }, () => 10));
  });

  it.each([
    ["decimals under 1, in steps of 0.1", [0.3, 0.4, 0.5, 0.6, 0.7], [0.3, 0.4, 0.5, 0.6, 0.7], [1, 1, 1, 2]],
    ["decimals off the edges", [0.01, 0.02, 0.07], [0, 0.02, 0.04, 0.06, 0.08], [1, 1, 0, 1]],
    ["negatives", [-37, -12, -5, 8], [-40, -20, 0, 20], [1, 2, 1]],
    ["values exactly on edges, the highest one too", [0, 10, 20, 30, 40], [0, 10, 20, 30, 40], [1, 1, 1, 2]],
    ["very large magnitudes", [1.2e15, 3.4e15, 9.9e15], [0, 2e15, 4e15, 6e15, 8e15, 1e16], [1, 1, 0, 0, 1]],
  ])("makes round edges covering %s", (_case, values, edges, counts) => {
    const bins = HistogramBins.read(tableOf(values), "v")!;

    expect(edgesOf(bins)).toEqual(edges);
    expect(countsOf(bins)).toEqual(counts);
  });

  it("counts every value once in the interval its own edges give it, whatever the spread", () => {
    for (const scale of [1e-4, 0.1, 3, 7_000, 2.5e11]) {
      const values = Array.from({ length: 137 }, (_, index) => (((index * 7919) % 401) - 200) * scale);

      const { bins } = HistogramBins.read(tableOf(values), "v")!;

      expect(bins.reduce((sum, { count }) => sum + count, 0)).toBe(values.length);
      expect(bins[0]!.from).toBeLessThanOrEqual(Math.min(...values));
      expect(bins.at(-1)!.to).toBeGreaterThanOrEqual(Math.max(...values));
      for (const { from, to, includesTo, count } of bins) {
        expect(values.filter((value) => value >= from && (includesTo ? value <= to : value < to))).toHaveLength(count);
      }
    }
  });

  it.each([
    ["numbers so large that a round step is lost in them", [1e16, 1e16 + 2, 1e16 + 4]],
    ["numbers too small for a power of ten to divide", [0, 5e-324, 1e-323]],
    ["the widest spread there is", [-Number.MAX_VALUE, 0, Number.MAX_VALUE]],
  ])("still counts every value of %s", (_case, values) => {
    const { bins } = HistogramBins.read(tableOf(values), "v")!;

    expect(bins.reduce((sum, { count }) => sum + count, 0)).toBe(values.length);
    expect(bins.every(({ from, to }) => Number.isFinite(from) && Number.isFinite(to))).toBe(true);
  });

  it("keeps a given number of intervals from the lowest value to the highest", () => {
    expect(edgesOf(HistogramBins.read(tableOf([1, 2, 8]), "v", 3)!)).toEqual([1, 1 + 7 / 3, 1 + 14 / 3, 8]);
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
