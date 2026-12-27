import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AreaChart, BarChart, Histogram, LineChart, ScatterChart, type ChartSeries } from "../../../src/charts";
import type { PlotContent, PlotScales, PlotSize } from "../../../src/charts/engine/canvas-plot";
import { JsonTable, type JsonColumn, type JsonRow } from "../../../src/data";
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
  { name: "place", type: "utf8" },
  { name: "a", type: "float64" },
  { name: "b", type: "float64" },
  { name: "n", type: "int64" },
];
const TWO: readonly ChartSeries[] = [
  { column: "a", label: "Alpha" },
  { column: "b", label: "Beta" },
];
const ROWS: readonly JsonRow[] = [
  { place: "North", a: 4, b: -2, n: 0 },
  { place: "North", a: null, b: 6, n: 10 },
  { place: "South", a: 8, b: 1, n: 20 },
];
const SIZE: PlotSize = { width: 600, height: 200 };

const tableOf = (rows: readonly JsonRow[] = ROWS) => {
  const table = new JsonTable({ columns: COLUMNS });
  table.open();
  table.append(rows);
  table.close("complete");
  return table;
};
const plot = () => screen.getByRole("application", { name: "Readings" });
const press = (key: string) => fireEvent.keyDown(plot(), { key });
const announced = () => screen.getByTestId("chart-announcement").textContent;
const detail = () => screen.queryByTestId("chart-detail");
const latest = () => drawn.contents.at(-1)!;
const boxes = () => latest().shapes!(SIZE).map((shape) => ("boxes" in shape ? shape.boxes : []));

beforeEach(() => {
  drawn.contents.length = 0;
  stubJsdomLayout();
});
afterEach(cleanup);

describe("a chart of one series", () => {
  const paints = () => latest().shapes!(SIZE).map(({ paint }) => paint);
  const one = [TWO[0]!];

  it("fills bars and histograms with the first series colour, since ink over so much ground weighs too much", () => {
    render(<BarChart source={tableOf()} label="Readings" category="place" series={one} />);
    expect(paints()).toEqual(["var(--nt-color-series-1)"]);
    cleanup();

    render(<Histogram source={tableOf()} label="Readings" value="n" />);
    expect(paints()).toEqual(["var(--nt-color-series-1)"]);
  });

  it("keeps lines and points in ink", () => {
    render(<LineChart source={tableOf()} label="Readings" x="n" series={one} />);
    expect(latest().lines(600)[0]!.paint).toBe("var(--nt-color-text)");
    cleanup();

    render(<ScatterChart source={tableOf()} label="Readings" x="n" y="b" />);
    expect(paints()).toEqual(["var(--nt-color-text)"]);
  });
});

describe("AreaChart", () => {
  it("fills each series down to zero, with zero on its axis", () => {
    render(<AreaChart source={tableOf()} label="Readings" x="n" series={TWO} />);

    expect(
      latest()
        .lines(600)
        .map(({ isFilled }) => isFilled),
    ).toEqual([true, true]);
    expect(latest().y).toEqual([-2, 8]);
  });

  it("includes zero when every value is above it", () => {
    render(<AreaChart source={tableOf()} label="Readings" x="n" series={[TWO[0]!]} />);

    expect(latest().y).toEqual([0, 8]);
  });

  it("is explored like a line chart", () => {
    const onSelect = vi.fn();
    render(<AreaChart source={tableOf()} label="Readings" x="n" series={TWO} onSelect={onSelect} />);

    press("End");
    press("Enter");

    expect(announced()).toBe("n 20. Alpha: 8");
    expect(onSelect).toHaveBeenCalledWith({ kind: "row", series: "a", row: 2 });
  });
});

describe("BarChart", () => {
  const chart = (rows: readonly JsonRow[] = ROWS) => (
    <BarChart source={tableOf(rows)} label="Readings" category="place" series={TWO} />
  );

  it("draws one group per row, repeated categories included, side by side and in row order", () => {
    render(chart());

    expect(latest().categories?.count).toBe(3);
    expect([0, 1, 2].map((place) => latest().categories!.label(place))).toEqual(["North", "North", "South"]);
    const [alpha, beta] = boxes();
    expect(alpha!.map(({ y }) => y)).toEqual([4, 8]);
    expect(beta!.map(({ y }) => y)).toEqual([-2, 6, 1]);
    expect(alpha![0]!.x2).toBeCloseTo(beta![0]!.x1);
    expect(latest().x).toEqual([-0.5, 2.5]);
    expect(latest().y).toEqual([-2, 8]);
  });

  it("textures the series so that colour is not all that tells them apart", () => {
    render(chart());

    expect(latest().shapes!(SIZE).map((shape) => ("hatch" in shape ? shape.hatch : -1))).toEqual([0, 1]);
  });

  it("shows in its detail the bar being read, and no other", () => {
    render(chart());

    press("ArrowRight");
    press("ArrowDown");

    expect(announced()).toBe("place North. Beta: -2");
    expect(detail()!.textContent).toContain("Beta");
    expect(detail()!.textContent).not.toContain("Alpha");
    expect(plot().querySelectorAll("[data-marker]")).toHaveLength(1);
  });

  it("picks the bar under the pointer", () => {
    const onSelect = vi.fn();
    render(<BarChart source={tableOf()} label="Readings" category="place" series={TWO} onSelect={onSelect} />);

    fireEvent.click(plot(), { clientX: 2.2, clientY: 0 });

    expect(onSelect).toHaveBeenCalledWith({ kind: "row", series: "b", row: 2 });
  });
});

describe("Histogram", () => {
  const rows = [...ROWS, { place: "East", a: 6, b: 0, n: 30 }];

  it("draws the counts of its intervals, and says how many rows it left out", () => {
    render(<Histogram source={tableOf(rows)} label="Readings" value="a" binCount={2} />);

    expect(boxes()[0]).toEqual([
      { x1: 4, x2: 6, y: 1 },
      { x1: 6, x2: 8, y: 2 },
    ]);
    expect(latest().y).toEqual([0, 2]);
    screen.getByText("Rows left out, with no number to count: 1");
  });

  it("selects an interval, closed at its start and open at its end but for the last", () => {
    const onSelect = vi.fn();
    render(<Histogram source={tableOf(rows)} label="Readings" value="a" binCount={2} onSelect={onSelect} />);

    press("ArrowRight");
    expect(announced()).toBe("a [4, 6). Count: 1");
    press("Enter");
    press("End");
    expect(announced()).toBe("a [6, 8]. Count: 2");

    expect(onSelect).toHaveBeenCalledWith({ kind: "interval", from: 4, to: 6, count: 1, includesTo: false });
  });

  it("marks the interval it is given", () => {
    const selection = { kind: "interval", from: 6, to: 8, count: 2, includesTo: true } as const;
    render(<Histogram source={tableOf(rows)} label="Readings" value="a" binCount={2} selection={selection} />);

    expect(plot().querySelector<HTMLElement>('[data-marker="selected"]')!.style.left).toBe("7px");
  });

  it.each([
    ["to the right of a bar in the left half", [4, 8], "Home", "6px"],
    ["to the left of a bar in the right half", [150, 170], "End", "160px"],
    ["by its centre when there is no room beside it", [0, 190], "End", "142.5px"],
  ])("sets the detail %s", (_case, values, key, left) => {
    const table = tableOf(values.map((a, n) => ({ place: "x", a, b: 0, n })));
    render(<Histogram source={table} label="Readings" value="a" binCount={2} />);

    press(key);

    expect(detail()!.style.left).toBe(left);
  });

  it("lists the intervals and their counts beside the rows", async () => {
    render(<Histogram source={tableOf(rows)} label="Readings" value="a" binCount={2} />);

    fireEvent.click(screen.getByRole("button", { name: "Show table" }));

    const intervals = screen.getByRole("table", { name: "Intervals" });
    expect(
      within(intervals)
        .getAllByRole("row")
        .map((row) => row.textContent),
    ).toEqual(["aCount", "[4, 6)1", "[6, 8]2"]);
    expect((await screen.findByRole("grid", { name: "Readings" })).getAttribute("aria-rowcount")).toBe("5");
  });

  it("says there is nothing to draw when no row has a number", () => {
    render(<Histogram source={tableOf([{ place: "x", a: null, b: 1, n: 0 }])} label="Readings" value="a" />);

    expect(screen.getByText("There is no data to draw")).toBeDefined();
    expect(screen.getByText("Rows left out, with no number to count: 1")).toBeDefined();
  });
});

describe("ScatterChart", () => {
  const chart = () => <ScatterChart source={tableOf()} label="Readings" x="n" y="b" group="place" />;

  it("draws the points of each group with a shape of its own, and names them", () => {
    render(chart());

    const shapes = latest().shapes!(SIZE);
    expect(shapes.map((shape) => ("shape" in shape ? shape.shape : ""))).toEqual(["circle", "square"]);
    expect(
      within(screen.getByRole("list", { name: "Legend" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["North", "South"]);
  });

  it("shows the point being read, and follows it while rows arrive", () => {
    const table = new JsonTable({ columns: COLUMNS });
    table.open();
    table.append(ROWS);
    render(<ScatterChart source={table} label="Readings" x="n" y="b" />);

    press("End");
    expect(announced()).toBe("n 20. b: 1");
    act(() => table.append([{ place: "West", a: 1, b: 3, n: 5 }]));

    expect(detail()!.textContent).toContain("20");
  });

  it("says which measure and which group the value is of", () => {
    render(chart());

    press("Home");

    expect(announced()).toBe("n 0. North · b: -2");
    expect(detail()!.textContent).toContain("North · b");
  });

  it("closes on a pointer with no point in reach only what the pointer opened", () => {
    render(chart());

    fireEvent.pointerMove(plot(), { clientX: 20, clientY: 1, pointerType: "mouse" });
    expect(detail()).not.toBeNull();
    fireEvent.pointerMove(plot(), { clientX: 150, clientY: 100, pointerType: "mouse" });

    expect(detail()).toBeNull();
  });
});
