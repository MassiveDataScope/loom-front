import { describe, expect, it } from "vitest";
import { BarDrawing, type BarDrawingOptions } from "../../../src/charts/bar-drawing";
import { GroupedBarModel, StackedBarModel, type BarStyle } from "../../../src/charts/bar-model";
import type { BarLayout } from "../../../src/charts/bar-stack";
import type { PlotContent } from "../../../src/charts/engine/canvas-plot";
import { DEFAULT_CHART_LABELS } from "../../../src/charts/labels";
import { SeriesData } from "../../../src/charts/series-data";
import { JsonTable, type JsonRow } from "../../../src/data";

const STYLES: readonly BarStyle[] = [
  { column: "a", label: "A", paint: "red", dash: "", glyph: { hatch: 0 } },
  { column: "b", label: "B", paint: "blue", dash: "6 4", glyph: { hatch: 1 } },
];
const OPTIONS: BarDrawingOptions = {
  orientation: "vertical",
  references: [],
  formatNumber: String,
};

const ROWS: readonly JsonRow[] = [
  { place: "north", a: 3, b: 1 },
  { place: "south", a: 2, b: null },
];

describe("BarDrawing", () => {
  const tableOf = (rows: readonly JsonRow[]) => {
    const table = new JsonTable({
      columns: [
        { name: "place", type: "utf8" },
        { name: "a", type: "float64" },
        { name: "b", type: "float64" },
      ],
    });
    table.open();
    table.append(rows);
    table.close("complete");
    return table;
  };
  const modelOf = (layout: BarLayout, table: JsonTable) => {
    const data = SeriesData.readRows(table, "place", ["a", "b"])!;
    return layout === "grouped"
      ? new GroupedBarModel(data, STYLES, 0)
      : new StackedBarModel(data, STYLES, 0, layout, DEFAULT_CHART_LABELS);
  };
  const drawn = (
    { layout = "grouped", ...options }: Partial<BarDrawingOptions> & { readonly layout?: BarLayout } = {},
    table = tableOf(ROWS),
  ): PlotContent => new BarDrawing(modelOf(layout, table), { ...OPTIONS, ...options });
  const boxesOf = (content: ReturnType<typeof drawn>) =>
    content.shapes!({ width: 200, height: 100 }).map((shape) => ("boxes" in shape ? shape.boxes : []));

  it("draws one layer of boxes for each series over categories one unit apart", () => {
    const content = drawn();

    expect(content.x).toEqual([-0.5, 1.5]);
    expect(content.y).toEqual([0, 3]);
    expect(content.isHorizontal).toBe(false);
    expect(boxesOf(content).map((boxes) => boxes.map(({ y }) => y))).toEqual([[3, 2], [1]]);
    expect(content.shapes!({ width: 200, height: 100 }).map(({ paint }) => paint)).toEqual(["red", "blue"]);
  });

  it("holds the references in the rules and in the span of y", () => {
    const content = drawn({ references: [{ label: "Goal", value: 10 }] });

    expect(content.rules).toEqual([10]);
    expect(content.y).toEqual([0, 10]);
  });

  it("lays the categories down the side when horizontal", () => {
    expect(drawn({ orientation: "horizontal" }).isHorizontal).toBe(true);
  });

  it("piles the shares of each row out of 100 in a percent layout", () => {
    const content = drawn({ layout: "percent" });

    expect(content.y).toEqual([0, 100]);
    expect(boxesOf(content).map((boxes) => boxes.map(({ from, y }) => [from, y]))).toEqual([
      [
        [0, 75],
        [0, 100],
      ],
      [[75, 100]],
    ]);
  });

  it("keeps the names of the categories after the source moves on", () => {
    const table = tableOf(ROWS);
    const content = drawn({}, table);

    table.open();
    table.append([{ place: "east", a: 1, b: 1 }]);

    expect([0, 1].map((place) => content.categories!.label(place))).toEqual(["north", "south"]);
  });
});
