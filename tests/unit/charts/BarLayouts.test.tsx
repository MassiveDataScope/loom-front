import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BarChart, DEFAULT_CHART_LABELS, type BarChartProps, type ChartSeries } from "../../../src/charts";
import type { PlotContent, PlotScales, PlotSize } from "../../../src/charts/engine/canvas-plot";
import { JsonTable, LiveTable, type JsonColumn, type JsonRow, type TabularSource } from "../../../src/data";
import { stubJsdomLayout } from "../../support/jsdom-layout";

const drawn = vi.hoisted(() => ({ contents: [] as PlotContent[], cleared: 0 }));

/** jsdom has no canvas: the drawing is recorded, and the values of both axes map to themselves. */
vi.mock("../../../src/charts/engine/canvas-plot", () => ({
  CanvasPlot: class {
    private readonly onScales: (scales: PlotScales) => void;
    constructor(_host: HTMLElement, _label: string, onScales: (scales: PlotScales) => void) {
      this.onScales = onScales;
    }
    clear() {
      drawn.cleared += 1;
    }
    draw(content: PlotContent) {
      drawn.contents.push(content);
      this.onScales({
        x: (value) => value,
        y: (value) => value,
        xValueAt: (pixel) => pixel,
        width: 200,
        ...(content.isHorizontal && { horizontal: { height: 100 } }),
      });
    }
    destroy() {}
  },
}));

const COLUMNS: readonly JsonColumn[] = [
  { name: "place", type: "utf8" },
  { name: "a", type: "float64" },
  { name: "b", type: "float64" },
];
const TWO: readonly ChartSeries[] = [
  { column: "a", label: "Alpha" },
  { column: "b", label: "Beta" },
];
const ROWS: readonly JsonRow[] = [
  { place: "North", a: 4, b: 6 },
  { place: "East", a: null, b: 5 },
  { place: "South", a: 0, b: 0 },
];
const SIZE: PlotSize = { width: 600, height: 200 };
/** As the machine running the tests writes them. */
const { formatNumber, formatShare } = DEFAULT_CHART_LABELS;

const tableOf = (rows: readonly JsonRow[] = ROWS) => {
  const table = new JsonTable({ columns: COLUMNS });
  table.open();
  table.append(rows);
  table.close("complete");
  return table;
};
const chart = (props: Partial<BarChartProps> = {}, source: TabularSource = tableOf()) => (
  <BarChart source={source} label="Readings" category="place" series={TWO} {...props} />
);
const plot = () => screen.getByRole("application", { name: "Readings" });
const press = (key: string) => fireEvent.keyDown(plot(), { key });
const announced = () => screen.getByTestId("chart-announcement").textContent;
const detail = () => screen.queryByTestId("chart-detail");
const latest = () => drawn.contents.at(-1)!;
const boxes = () => latest().shapes!(SIZE).map((shape) => ("boxes" in shape ? shape.boxes : []));
const marker = (kind: string) => plot().querySelector<HTMLElement>(`[data-marker="${kind}"]`)!;
const spans = () => boxes().map((series) => series.map(({ from, y }) => [from ?? 0, y]));

beforeEach(() => {
  drawn.contents.length = 0;
  drawn.cleared = 0;
  stubJsdomLayout();
});
afterEach(cleanup);

describe("BarChart laid out horizontally", () => {
  it("asks for a drawing whose categories run down the side, in the order of the rows", () => {
    render(chart({ orientation: "horizontal" }));

    expect(latest().isHorizontal).toBe(true);
    expect([0, 1, 2].map((place) => latest().categories!.label(place))).toEqual(["North", "East", "South"]);
  });

  it("marks a bar at the end of its length, beside its category", () => {
    render(chart({ orientation: "horizontal" }));

    press("Home");

    expect([marker("active").style.left, marker("active").style.top]).toEqual(["4px", "-0.2px"]);
  });

  it("moves along the rows with left and right, and between series with up and down", () => {
    render(chart({ orientation: "horizontal" }));

    press("ArrowRight");
    press("ArrowRight");
    press("ArrowDown");

    expect(announced()).toBe("place East. Beta: 5");
  });

  it("picks the bar under the pointer, category by its height", () => {
    const onSelect = vi.fn();
    render(chart({ orientation: "horizontal", onSelect }));

    fireEvent.click(plot(), { clientX: 0, clientY: 1.2 });

    expect(onSelect).toHaveBeenCalledWith({ kind: "row", series: "b", row: 1 });
  });
});

describe("BarChart with stacked bars", () => {
  it("piles the series of a row, leaving a gap, not a zero, for a null", () => {
    render(chart({ layout: "stacked" }));

    expect(spans()).toEqual([
      [
        [0, 4],
        [0, 0],
      ],
      [
        [4, 10],
        [0, 5],
        [0, 0],
      ],
    ]);
    expect(latest().y).toEqual([0, 10]);
  });

  it("shows and reads out the value of a segment with the total of its bar", () => {
    render(chart({ layout: "stacked" }));

    press("Home");
    press("ArrowDown");

    expect(announced()).toBe("place North. Beta: 6. Total: 10");
    expect(detail()!.textContent).toContain("Beta6");
    expect(detail()!.textContent).toContain("Total10");
  });

  it("states a total as formatNumber writes it, not as a longer decimal", () => {
    render(chart({ layout: "stacked" }, tableOf([{ place: "x", a: 0.1, b: 0.2 }])));

    press("Home");

    expect(announced()).toBe(`place x. Alpha: 0.1. Total: ${formatNumber(0.3)}`);
  });

  it("picks the segment the pointer is in", () => {
    const onSelect = vi.fn();
    render(chart({ layout: "stacked", onSelect }));

    fireEvent.click(plot(), { clientX: 0, clientY: 7 });
    fireEvent.click(plot(), { clientX: 0, clientY: 2 });

    expect(onSelect.mock.calls.map(([picked]) => picked.series)).toEqual(["b", "a"]);
  });

  it("adds the totals to the table of its rows", async () => {
    render(chart({ layout: "stacked" }));

    fireEvent.click(screen.getByRole("button", { name: "Show table" }));

    const grid = await screen.findByRole("grid", { name: "Readings" });
    expect(within(grid).getByRole("columnheader", { name: /Total/ })).toBeDefined();
    expect(within(grid).getAllByRole("gridcell", { name: "10" })).toHaveLength(1);
  });
});

describe("BarChart in percent", () => {
  it("fills each bar up to a hundred, its axis in percent", () => {
    render(chart({ layout: "percent" }));

    expect(spans()).toEqual([
      [[0, 40]],
      [
        [40, 100],
        [0, 100],
      ],
    ]);
    expect(latest().y).toEqual([0, 100]);
    expect(latest().formatNumber(40)).toBe(formatShare(40));
  });

  it("keeps the real value beside the share", () => {
    render(chart({ layout: "percent" }));

    press("Home");

    expect(announced()).toBe(`place North. Alpha: 4 (${formatShare(40)}). Total: 10`);
    expect(detail()!.textContent).toContain(`4 (${formatShare(40)})`);
  });

  it("draws nothing for a total of zero, and states no share of it", () => {
    render(chart({ layout: "percent" }));

    press("End");

    expect(announced()).toBe("place South. Alpha: 0. Total: 0");
    expect(
      boxes()
        .flat()
        .every(({ y }) => Number.isFinite(y)),
    ).toBe(true);
    expect(detail()!.textContent).not.toContain("NaN");
  });

  it("adds totals and shares to the table of its rows", async () => {
    render(chart({ layout: "percent" }));

    fireEvent.click(screen.getByRole("button", { name: "Show table" }));

    const grid = await screen.findByRole("grid", { name: "Readings" });
    expect(within(grid).getByRole("columnheader", { name: /Alpha, share/ })).toBeDefined();
    expect(within(grid).getAllByRole("gridcell", { name: /^40\s?%$/ })).toHaveLength(1);
  });
});

describe.each(["stacked", "percent"] as const)("BarChart %s with a negative value", (layout) => {
  const bad = [...ROWS, { place: "West", a: 1, b: -7777 }];
  const message = 'Row 3, column "b" is negative, so the total of its bar would mislead';

  it("says which row and column, never the value, and draws nothing", () => {
    render(chart({ layout }, tableOf(bad)));

    const notice = screen.getByRole("status");
    expect(notice.textContent).toBe(`These rows cannot be drawn — ${message}`);
    expect(notice.textContent).not.toContain("7777");
    expect(plot().getAttribute("tabindex")).toBe("-1");
    expect(drawn.contents).toHaveLength(0);
  });

  it("tells the product once", () => {
    const onProblem = vi.fn();
    const { rerender } = render(chart({ layout, onProblem }, tableOf(bad)));

    rerender(chart({ layout, onProblem }, tableOf(bad)));

    expect(onProblem).toHaveBeenCalledTimes(1);
    expect(onProblem).toHaveBeenCalledWith({ kind: "negative_in_stack", row: 3, column: "b", message });
  });
});

describe("BarChart stacked over a live source", () => {
  it("numbers the refused row in the whole result, and draws again once it has left", () => {
    const table = new LiveTable({ columns: COLUMNS, maxRows: 2, schedule: (run) => (run(), () => {}) });
    table.open();
    const onProblem = vi.fn();
    render(chart({ layout: "stacked", onProblem }, table));

    act(() => table.append([ROWS[0]!, ROWS[1]!, { place: "West", a: -1, b: 1 }]));
    expect(onProblem).toHaveBeenCalledWith(expect.objectContaining({ row: 2, column: "a" }));
    act(() => table.append([ROWS[0]!, ROWS[0]!]));

    expect(screen.queryByRole("status")).toBeNull();
    expect(plot().getAttribute("tabindex")).toBe("0");
  });
});

describe("BarChart grouped", () => {
  it("still draws a negative value", () => {
    render(chart({}, tableOf([{ place: "x", a: -1, b: 1 }])));

    expect(screen.queryByRole("status")).toBeNull();
    expect(spans()[0]).toEqual([[0, -1]]);
  });
});

describe.each(["stacked", "percent"] as const)("BarChart %s with a total too large to hold", (layout) => {
  const huge = [ROWS[0]!, { place: "x", a: 1.5e308, b: 1.5e308 }];
  const message = 'Row 1, column "b" makes the total of its bar too large to draw';

  it("is refused like any pile whose total would mislead", () => {
    const onProblem = vi.fn();
    render(chart({ layout, onProblem }, tableOf(huge)));

    expect(screen.getByRole("status").textContent).toBe(`These rows cannot be drawn — ${message}`);
    expect(drawn.contents).toHaveLength(0);
    expect(onProblem).toHaveBeenCalledWith({ kind: "total_overflow", row: 1, column: "b", message });
  });
});
