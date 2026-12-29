import { describe, expect, it } from "vitest";
import { RangeBand } from "../../../src/charts/range-band";
import { RangeDrawing, type RangeDrawingOptions } from "../../../src/charts/range-drawing";
import { SeriesData } from "../../../src/charts/series-data";
import { JsonTable, type JsonRow } from "../../../src/data";

const STYLE = { column: "mid", label: "Typical", paint: "red", dash: "" };
const OPTIONS: RangeDrawingOptions = { references: [], formatNumber: String, formatTime: undefined };

const ROWS: readonly JsonRow[] = [
  { hour: 0, mid: 5, low: 4, high: 6 },
  { hour: 1, mid: 6, low: 9777, high: 2 },
];

describe("RangeDrawing", () => {
  const tableOf = (rows: readonly JsonRow[]) => {
    const table = new JsonTable({
      columns: ["hour", "mid", "low", "high"].map((name) => ({ name, type: "float64" as const })),
    });
    table.open();
    table.append(rows);
    table.close("complete");
    return table;
  };
  const drawn = (table = tableOf(ROWS), options: Partial<RangeDrawingOptions> = {}) => {
    const data = SeriesData.read(table, "hour", ["mid", "low", "high"])!;
    return RangeDrawing.of(data, new RangeBand(data), STYLE, { ...OPTIONS, ...options });
  };
  const endsOf = (content: ReturnType<typeof drawn>, width = 800) =>
    content.bands!(width)[0]!.points.map(({ low, high }) => [low, high]);

  it("draws the typical line over the band, with no band where the row is inverted", () => {
    const content = drawn();

    expect(content.lines(800)[0]!.points.map(({ y }) => y)).toEqual([5, 6]);
    expect(endsOf(content)).toEqual([
      [4, 6],
      [null, null],
    ]);
    expect(content.y).toEqual([4, 6]);
  });

  it("holds the references in the rules and in the span of y", () => {
    const content = drawn(tableOf(ROWS), { references: [{ label: "Goal", value: 20 }] });

    expect(content.rules).toEqual([20]);
    expect(content.y).toEqual([4, 20]);
  });

  it("keeps the extremes of both edges when it reduces a long band", () => {
    const rows = Array.from({ length: 1000 }, (_, hour) => ({
      hour,
      mid: 50,
      low: hour === 123 ? 1 : 40,
      high: hour === 432 ? 99 : 60,
    }));

    const ends = endsOf(drawn(tableOf(rows)), 10);

    expect(ends.length).toBeLessThan(100);
    expect(ends).toContainEqual([1, 60]);
    expect(ends).toContainEqual([40, 99]);
  });

  it("keeps the ends of the range after the source moves on", () => {
    const table = tableOf(ROWS);
    const content = drawn(table);

    table.open();
    table.append([{ hour: 7, mid: 1, low: 0, high: 2 }]);

    expect(endsOf(content)).toEqual([
      [4, 6],
      [null, null],
    ]);
  });
});
