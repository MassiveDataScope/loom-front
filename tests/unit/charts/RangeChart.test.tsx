import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RangeChart, type RangeChartProps } from "../../../src/charts";
import type { PlotContent, PlotScales } from "../../../src/charts/engine/canvas-plot";
import { JsonTable, type JsonColumn, type JsonRow, type TabularSource } from "../../../src/data";
import { stubJsdomLayout } from "../../support/jsdom-layout";

const drawn = vi.hoisted(() => ({ contents: [] as PlotContent[] }));

/** jsdom has no canvas: the drawing is recorded, and x and y map to themselves. */
vi.mock("../../../src/charts/engine/canvas-plot", () => ({
  CanvasPlot: class {
    private readonly onScales: (scales: PlotScales) => void;
    constructor(_host: HTMLElement, _label: string, onScales: (scales: PlotScales) => void) {
      this.onScales = onScales;
    }
    clear() {}
    draw(content: PlotContent) {
      drawn.contents.push(content);
      this.onScales({ x: (value) => value, y: (value) => value, xValueAt: (pixel) => pixel, width: 200 });
    }
    destroy() {}
  },
}));

const COLUMNS: readonly JsonColumn[] = [
  { name: "hour", type: "int64" },
  { name: "mid", type: "float64" },
  { name: "low", type: "float64" },
  { name: "high", type: "float64" },
];
const ROWS: readonly JsonRow[] = [
  { hour: 0, mid: 5, low: 4, high: 6 },
  { hour: 1, mid: null, low: 3, high: 8 },
  { hour: 2, mid: 6, low: null, high: 9 },
  { hour: 3, mid: 7, low: 9777, high: 2 },
  { hour: 4, mid: 8, low: 7, high: 10 },
];
const GOAL = [{ label: "Goal", value: 20 }];
const MESSAGE = 'Row 3, column "low" holds a minimum above its maximum';

const tableOf = (rows: readonly JsonRow[] = ROWS) => {
  const table = new JsonTable({ columns: COLUMNS });
  table.open();
  table.append(rows);
  table.close("complete");
  return table;
};
const chart = (props: Partial<RangeChartProps> = {}, source: TabularSource = tableOf()) => (
  <RangeChart source={source} label="Readings" x="hour" typical="mid" min="low" max="high" {...props} />
);
const plot = () => screen.getByRole("application", { name: "Readings" });
const press = (key: string) => fireEvent.keyDown(plot(), { key });
const announced = () => screen.getByTestId("chart-announcement").textContent;
const detail = () => screen.queryByTestId("chart-detail");
const latest = () => drawn.contents.at(-1)!;
const band = (width = 800) => latest().bands!(width)[0]!.points.map(({ low, high }) => [low, high]);

beforeEach(() => {
  drawn.contents.length = 0;
  stubJsdomLayout();
});
afterEach(cleanup);

describe("RangeChart with a typical column named as the range entry", () => {
  it("lists both in the legend and in the detail without duplicate keys", () => {
    const complaints = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const table = new JsonTable({
      columns: [
        { name: "hour", type: "int64" },
        { name: "range", type: "float64" },
        { name: "low", type: "float64" },
        { name: "high", type: "float64" },
      ],
    });
    table.open();
    table.append([{ hour: 0, range: 5, low: 4, high: 6 }]);
    table.close("complete");
    render(chart({ typical: "range" }, table));

    press("ArrowRight");

    const legend = within(screen.getByRole("list", { name: "Legend" })).getAllByRole("listitem");
    expect(legend).toHaveLength(2);
    expect(within(detail()!).getAllByRole("listitem", { hidden: true })).toHaveLength(2);
    expect(complaints).not.toHaveBeenCalled();
    complaints.mockRestore();
  });
});

describe("RangeChart drawing", () => {
  it("draws the typical line and the band, each with its own gaps", () => {
    render(chart({ references: GOAL }));

    expect(
      latest()
        .lines(800)[0]!
        .points.map(({ y }) => y),
    ).toEqual([5, null, 6, 7, 8]);
    expect(band()).toEqual([
      [4, 6],
      [3, 8],
      [null, null],
      [null, null],
      [7, 10],
    ]);
    expect(latest().rules).toEqual([20]);
    // The minimum and maximum of the inverted row are a gap, and do not stretch the axis.
    expect(latest().y).toEqual([3, 20]);
  });

  it("names the line and the band in its legend, with the reference", () => {
    render(chart({ references: GOAL }));

    const items = within(screen.getByRole("list", { name: "Legend" })).getAllByRole("listitem");

    expect(items.map((item) => item.textContent)).toEqual(["Typical", "Range", "Goal: 20"]);
  });

  it("keeps both extremes of a long band while leaving only what a pixel can show", () => {
    const rows = Array.from({ length: 5000 }, (_, hour) => ({
      hour,
      mid: 50,
      low: hour === 1234 ? 1 : 40 + (hour % 3),
      high: hour === 4321 ? 99 : 60 + (hour % 5),
    }));
    render(chart({}, tableOf(rows)));

    const points = latest().bands!(100)[0]!.points;

    expect(points.length).toBeLessThan(2000);
    expect(Math.min(...points.map(({ low }) => low!))).toBe(1);
    expect(Math.max(...points.map(({ high }) => high!))).toBe(99);
  });
});

describe("RangeChart read point by point", () => {
  it("shows the typical value, the range and the references", () => {
    render(chart({ references: GOAL }));

    press("Home");

    expect(announced()).toBe("hour 0. Typical: 5, range 4 – 6");
    expect(detail()!.textContent).toContain("Typical5");
    expect(detail()!.textContent).toContain("Range4 – 6");
    expect(detail()!.textContent).toContain("Goal20");
  });

  it("has one series: up and down stay on it, and it is selected by its typical column", () => {
    const onSelect = vi.fn();
    render(chart({ onSelect }));

    press("End");
    press("ArrowDown");
    press("Enter");

    expect(announced()).toBe("hour 4. Typical: 8, range 7 – 10");
    expect(onSelect).toHaveBeenCalledWith({ kind: "row", series: "mid", row: 4 });
  });

  it("picks the nearest x", () => {
    const onSelect = vi.fn();
    render(chart({ onSelect }));

    fireEvent.click(plot(), { clientX: 2.2, clientY: 0 });

    expect(onSelect).toHaveBeenCalledWith({ kind: "row", series: "mid", row: 2 });
  });
});

describe("RangeChart with a minimum above its maximum", () => {
  it("says so where the range would be, and under the chart, never the value in a message", () => {
    render(chart());

    press("Home");
    press("ArrowRight");
    press("ArrowRight");
    press("ArrowRight");

    expect(detail()!.textContent).toContain("Rangeminimum above maximum");
    expect(screen.getByText("Rows with a minimum above the maximum, drawn with no range: 1")).toBeDefined();
  });

  it("tells the product once, with the row and the column", () => {
    const onProblem = vi.fn();
    const source = tableOf();
    const { rerender } = render(chart({ onProblem }, source));

    rerender(chart({ onProblem }, source));

    expect(onProblem).toHaveBeenCalledTimes(1);
    expect(onProblem).toHaveBeenCalledWith({ kind: "range_inverted", row: 3, column: "low", message: MESSAGE });
  });
});

describe("RangeChart over its source", () => {
  it("lists the references and the rows in its table", async () => {
    render(chart({ references: GOAL }));

    fireEvent.click(screen.getByRole("button", { name: "Show table" }));

    expect(within(screen.getByRole("list", { name: "Reference lines" })).getByText("Goal: 20")).toBeDefined();
    expect((await screen.findByRole("grid", { name: "Readings" })).getAttribute("aria-rowcount")).toBe("6");
  });

  it("draws the rows that arrive", () => {
    const table = new JsonTable({ columns: COLUMNS });
    table.open();
    table.append([ROWS[0]!]);
    render(chart({}, table));

    act(() => table.append([ROWS[4]!]));

    expect(band()).toEqual([
      [4, 6],
      [7, 10],
    ]);
  });
});
