import { describe, expect, it } from "vitest";
import { LineDrawing, type LineDrawingOptions } from "../../../src/charts/line-drawing";
import { SeriesData } from "../../../src/charts/series-data";
import { JsonTable } from "../../../src/data";

const STYLES = [
  { column: "a", label: "A", paint: "red", dash: "" },
  { column: "b", label: "B", paint: "blue", dash: "6 4" },
];
const OPTIONS: LineDrawingOptions = { isFilled: false, references: [], formatNumber: String, formatTime: undefined };

describe("LineDrawing", () => {
  const drawn = (options: Partial<LineDrawingOptions> = {}) => {
    const table = new JsonTable({ columns: ["hour", "a", "b"].map((name) => ({ name, type: "float64" as const })) });
    table.open();
    table.append([
      { hour: 0, a: 5, b: 8 },
      { hour: 1, a: 7, b: null },
    ]);
    table.close("complete");
    return new LineDrawing(SeriesData.read(table, "hour", ["a", "b"])!, STYLES, { ...OPTIONS, ...options });
  };

  it("draws one line for each series, with its gaps", () => {
    const lines = drawn().lines(800);

    expect(lines.map(({ paint, dash }) => [paint, dash])).toEqual([
      ["red", ""],
      ["blue", "6 4"],
    ]);
    expect(lines.map(({ points }) => points.map(({ y }) => y))).toEqual([
      [5, 7],
      [8, null],
    ]);
  });

  it("starts the span of y at the lowest value of a line chart", () => {
    const content = drawn({ references: [{ label: "Goal", value: 10 }] });

    expect(content.rules).toEqual([10]);
    expect(content.y).toEqual([5, 10]);
  });

  it("starts the span of y at zero and fills down to it in an area chart", () => {
    const content = drawn({ isFilled: true });

    expect(content.y).toEqual([0, 8]);
    expect(content.lines(800).map(({ isFilled }) => isFilled)).toEqual([true, true]);
  });
});
