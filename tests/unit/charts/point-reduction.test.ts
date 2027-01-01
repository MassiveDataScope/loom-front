import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PointReduction, type SeriesPoint } from "../../../src/charts/point-reduction";

/** One point per value, one unit of x apart. */
const pointsOf = (values: readonly (number | null)[]): SeriesPoint[] => values.map((y, row) => ({ row, x: row, y }));
const rowsOf = (points: readonly SeriesPoint[]) => points.map((point) => point.row);
/** Four values in a column of pixels and the gaps around them. */
const MAX_POINTS_PER_PIXEL = 9;

describe("PointReduction", () => {
  it("keeps the first, the lowest, the highest and the last point of each column of pixels, in order", () => {
    const reduction = new PointReduction((x) => x / 6);
    expect(rowsOf(reduction.reduce(pointsOf([5, 4, 9, 6, 1, 5, 7, 7])))).toEqual([0, 2, 4, 5, 6, 7]);
  });

  it("leaves a series with room for every point as it is", () => {
    const points = pointsOf([3, null, 2]);
    expect(new PointReduction((x) => x * 10).reduce(points)).toEqual(points);
  });

  it("keeps a gap inside a column of pixels and across several", () => {
    const reduction = new PointReduction((x) => x / 4);
    const reduced = reduction.reduce(pointsOf([1, null, null, 1, null, null, null, null, 2, 2, 2, 2]));
    expect(reduced.map((point) => point.y)).toEqual([1, null, 1, null, 2, 2]);
  });

  it("follows x, not the rows, when the two run in different orders", () => {
    const points = pointsOf([1, 9, 0, 5]).map((point) => ({ ...point, row: 3 - point.row }));
    expect(new PointReduction(() => 0).reduce(points)).toEqual(points);
  });

  it("keeps every break between the values it leaves in a column of pixels", () => {
    const points = pointsOf([null, 5, null, 5, null, 1, null, null, 9, null, 5, null]);
    const reduced = new PointReduction(() => 0).reduce(points);
    expect(rowsOf(reduced)).toEqual([0, 1, 2, 5, 6, 8, 9, 10, 11]);
  });

  it("answers nothing for nothing", () => {
    expect(new PointReduction((x) => x).reduce([])).toEqual([]);
  });

  it("never loses an end, an extreme or a gap, nor invents a point, whatever the series", () => {
    const value = fc.option(fc.integer({ min: -1000, max: 1000 }), { nil: null });
    fc.assert(
      fc.property(
        fc.array(value, { minLength: 1, maxLength: 400 }),
        fc.integer({ min: 1, max: 40 }),
        (values, width) => {
          const points = pointsOf(values);
          const reduced = new PointReduction((x) => (x * width) / points.length).reduce(points);
          const numbers = values.filter((y) => y !== null);
          const kept = reduced.flatMap((point) => (point.y === null ? [] : [point.y]));

          expect(reduced.length).toBeLessThanOrEqual(width * MAX_POINTS_PER_PIXEL);
          expect(reduced.every((point) => points[point.row] === point)).toBe(true);
          expect(rowsOf(reduced)).toEqual([...rowsOf(reduced)].sort((a, b) => a - b));
          expect(kept[0]).toBe(numbers[0]);
          expect(kept.at(-1)).toBe(numbers.at(-1));
          if (numbers.length > 0) {
            expect(Math.min(...kept)).toBe(Math.min(...numbers));
            expect(Math.max(...kept)).toBe(Math.max(...numbers));
          }
          expect(reduced.some((point) => point.y === null)).toBe(values.includes(null));
          reduced.forEach((point, at) => {
            const next = reduced[at + 1];
            if (!next || point.y === null || next.y === null) return;
            expect(values.slice(point.row, next.row)).not.toContain(null);
          });
        },
      ),
    );
  });
});
