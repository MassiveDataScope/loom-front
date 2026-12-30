import { describe, expect, it } from "vitest";
import type { BarLayout } from "../../../src/charts/bar-stack";
import { BarSeries } from "../../../src/charts/bar-series";
import { GroupedBarModel } from "../../../src/charts/grouped-bar-model";
import { DEFAULT_CHART_LABELS } from "../../../src/charts/labels";
import { PercentBarModel } from "../../../src/charts/percent-bar-model";
import { SeriesData } from "../../../src/charts/series-data";
import { StackedBarModel } from "../../../src/charts/stacked-bar-model";
import { JsonTable } from "../../../src/data";

const STYLES = [
  { column: "a", label: "A", paint: "red", dash: "" },
  { column: "b", label: "B", paint: "blue", dash: "6 4" },
];
describe("bar models", () => {
  /** Values of y are pixels from the top of a plot 100 high; x is a value as it is. */
  const SCALES = {
    x: (value: number) => value,
    y: (value: number) => 100 - value,
    xValueAt: (pixel: number) => pixel,
    width: 200,
  };

  const modelOf = (layout: BarLayout) => {
    const table = new JsonTable({
      columns: [
        { name: "place", type: "utf8" },
        { name: "a", type: "float64" },
        { name: "b", type: "float64" },
      ],
    });
    table.open();
    table.append([
      { place: "north", a: 30, b: 10 },
      { place: "south", a: 0, b: null },
    ]);
    table.close("complete");
    const data = SeriesData.readRows(table, "place", ["a", "b"])!;
    return new BarSeries(data, STYLES, 0).modelFor(layout, DEFAULT_CHART_LABELS);
  };

  describe("BarSeries", () => {
    it.each([
      ["grouped", GroupedBarModel],
      ["stacked", StackedBarModel],
      ["percent", PercentBarModel],
    ] as const)("answers the model of a %s layout", (layout, model) => {
      expect(modelOf(layout).constructor).toBe(model);
    });
  });

  describe("GroupedBarModel", () => {
    it("sets the bars of a row side by side from zero", () => {
      const model = modelOf("grouped");

      expect(model.boxesOf(0)).toEqual([{ x1: -0.4, x2: 0, y: 30 }, expect.objectContaining({ y: 0 })]);
      expect(model.valueSpan([])).toEqual([0, 30]);
    });

    it("picks the series by the side of the slot the pointer is on", () => {
      expect(modelOf("grouped").pick({ x: 0.2, y: 0 }, SCALES)).toEqual({ position: 0, series: 1 });
    });
  });

  describe("StackedBarModel", () => {
    it("piles each series on those before it", () => {
      const model = modelOf("stacked");

      expect(model.boxesOf(1)).toEqual([{ x1: -0.4, x2: 0.4, from: 30, y: 40 }]);
      expect(model.valueSpan([])).toEqual([0, 40]);
    });

    it("picks the segment nearest to the pointer, marks its middle and reads the total", () => {
      const model = modelOf("stacked");

      const place = model.pick({ x: 0, y: 62 }, SCALES);

      expect(place).toEqual({ position: 0, series: 1 });
      expect(model.spot(place).y).toBe(35);
      expect(model.read(place)).toMatchObject({ value: "10", total: "40" });
    });

    it("has nowhere to mark a segment there is not", () => {
      expect(modelOf("stacked").spot({ position: 1, series: 1 }).y).toBeNull();
    });
  });

  describe("PercentBarModel", () => {
    it("piles shares out of 100 and reads each value with its own", () => {
      const model = modelOf("percent");

      expect(model.boxesOf(1)).toEqual([{ x1: -0.4, x2: 0.4, from: 75, y: 100 }]);
      expect(model.valueSpan([])).toEqual([0, 100]);
      expect(model.read({ position: 0, series: 1 })).toMatchObject({ value: "10 (25%)", total: "40" });
    });
  });
});
