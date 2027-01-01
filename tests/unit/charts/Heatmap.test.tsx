import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CHART_LABELS, Heatmap, type HeatmapProps } from "../../../src/charts";
import type { PlotContent, PlotScales, PlotSize } from "../../../src/charts/engine/canvas-plot";
import type { PlotTiles } from "../../../src/charts/engine/shape-painter";
import { JsonTable, LiveTable, type JsonColumn, type JsonRow, type TabularSource } from "../../../src/data";
import { stubJsdomLayout } from "../../support/jsdom-layout";

const drawn = vi.hoisted(() => ({ contents: [] as PlotContent[] }));

/** jsdom has no canvas: the drawing is recorded, and a value of an axis falls ten pixels along for each unit. */
vi.mock("../../../src/charts/engine/canvas-plot", () => ({
  CanvasPlot: class {
    private readonly onScales: (scales: PlotScales) => void;
    constructor(_host: HTMLElement, _label: string, onScales: (scales: PlotScales) => void) {
      this.onScales = onScales;
    }
    clear() {}
    draw(content: PlotContent) {
      drawn.contents.push(content);
      this.onScales({
        x: (value) => value * 10,
        y: (value) => value * 10,
        xValueAt: (pixel) => pixel / 10,
        width: 200,
      });
    }
    destroy() {}
  },
}));

const COLUMNS: readonly JsonColumn[] = [
  { name: "hour", type: "utf8" },
  { name: "day", type: "utf8" },
  { name: "count", type: "float64" },
];
/** Two days by three hours: one cell has no row and one a null. */
const ROWS: readonly JsonRow[] = [
  { hour: "9h", day: "Mon", count: 0 },
  { hour: "10h", day: "Mon", count: 10 },
  { hour: "11h", day: "Mon", count: null },
  { hour: "9h", day: "Tue", count: 3 },
  { hour: "11h", day: "Tue", count: 5 },
];
const SIZE: PlotSize = { width: 600, height: 200 };
const { formatNumber, interval } = DEFAULT_CHART_LABELS;

const tableOf = (rows: readonly JsonRow[] = ROWS) => {
  const table = new JsonTable({ columns: COLUMNS });
  table.open();
  table.append(rows);
  table.close("complete");
  return table;
};
const chart = (props: Partial<HeatmapProps> = {}, source: TabularSource = tableOf()) => (
  <Heatmap source={source} label="Readings" x="hour" y="day" value="count" {...props} />
);
const plot = () => screen.getByRole("application", { name: "Readings" });
const press = (...keys: string[]) => keys.forEach((key) => fireEvent.keyDown(plot(), { key }));
const announced = () => screen.getByTestId("chart-announcement").textContent;
const detail = () => screen.queryByTestId("chart-detail");
const latest = () => drawn.contents.at(-1)!;
const layers = () => latest().shapes!(SIZE) as readonly PlotTiles[];
const cells = (layer: PlotTiles) => layer.tiles.map(({ x1, y1 }) => `${x1 + 0.5},${y1 + 0.5}`);
const scale = () =>
  within(screen.getByRole("list", { name: "Scale" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

beforeEach(() => {
  drawn.contents.length = 0;
  stubJsdomLayout();
});
afterEach(cleanup);

describe("Heatmap drawing", () => {
  it("is not made again when only the identity of the labels changes", () => {
    const table = tableOf();
    const { rerender } = render(chart({ labels: { noData: "Nothing" } }, table));

    rerender(chart({ labels: { noData: "Nothing" } }, table));

    expect(drawn.contents).toHaveLength(1);
  });

  it("lays out columns and rows in the order of their first row", () => {
    render(chart());

    expect([0, 1, 2].map((place) => latest().categories!.label(place))).toEqual(["9h", "10h", "11h"]);
    expect(latest().rows!.places).toEqual([0, 1]);
    expect(latest().rows!.places.map((place) => latest().rows!.label(place))).toEqual(["Mon", "Tue"]);
  });

  it("cuts the values into five steps of equal width and says what each covers", () => {
    render(chart());

    expect(scale()).toEqual([
      interval(0, 2, false),
      interval(2, 4, false),
      interval(4, 6, false),
      interval(6, 8, false),
      interval(8, 10, true),
      "No data",
    ]);
  });

  it("paints each cell by its step, and the cells with no row or a null apart and hollow", () => {
    render(chart());

    const painted = layers().map((layer) => [layer.paint, cells(layer), layer.isHollow === true]);

    expect(painted).toEqual([
      ["var(--nt-color-heat-1)", ["0,0"], false],
      ["var(--nt-color-heat-2)", ["0,1"], false],
      ["var(--nt-color-heat-3)", ["2,1"], false],
      ["var(--nt-color-heat-5)", ["1,0"], false],
      ["var(--nt-color-heat-none)", ["2,0", "1,1"], true],
    ]);
  });

  it("tells the steps apart by texture where there is one tone", () => {
    render(chart());

    const textures = layers().map(({ texture, forcedTexture }) => [texture, forcedTexture]);

    expect(textures).toEqual([
      ["solid", "outline"],
      ["solid", "diagonal"],
      ["solid", "dense"],
      ["solid", "solid"],
      ["dash", "dash"],
    ]);
  });

  it.each([
    [
      "values all equal",
      [
        { hour: "9h", day: "Mon", count: 4 },
        { hour: "10h", day: "Mon", count: 4 },
      ],
    ],
    ["a single cell", [{ hour: "9h", day: "Mon", count: 4 }]],
  ])("gives %s one step in the middle of the ramp", (_case, rows) => {
    render(chart({}, tableOf(rows)));

    expect(layers().map(({ paint }) => paint)).toEqual(["var(--nt-color-heat-3)"]);
    expect(scale()).toEqual([formatNumber(4), "No data"]);
  });

  it("leaves out rows with no column or row, and says so", () => {
    render(chart({}, tableOf([...ROWS, { hour: null, day: "Mon", count: 1 }])));

    expect(latest().categories!.count).toBe(3);
    expect(screen.getByText("Rows left out, with no place in the grid: 1")).toBeDefined();
  });
});

describe("Heatmap read cell by cell", () => {
  it("moves by cell with the four arrows, empty cells included", () => {
    render(chart());

    press("ArrowRight");
    expect(announced()).toBe("hour 9h. day Mon: 0");
    press("ArrowRight", "ArrowRight");
    expect(announced()).toBe("hour 11h. day Mon: No data");
    press("ArrowDown");
    expect(announced()).toBe("hour 11h. day Tue: 5");
    press("ArrowLeft");
    expect(announced()).toBe("hour 10h. day Tue: No data");
    press("ArrowUp");
    expect(announced()).toBe("hour 10h. day Mon: 10");
    expect(detail()!.textContent).toContain("day Mon10");
  });

  it("frames the cell being read", () => {
    render(chart());

    press("ArrowRight", "ArrowRight");

    const frame = plot().querySelector<HTMLElement>('[data-marker="active"]')!;
    expect([frame.dataset.shape, frame.style.left, frame.style.top, frame.style.width, frame.style.height]).toEqual([
      "box",
      "5px",
      "-5px",
      "10px",
      "10px",
    ]);
  });

  it("selects the row of a cell, and nothing from an empty one", () => {
    const onSelect = vi.fn();
    render(chart({ onSelect }));

    press("ArrowRight", "ArrowDown", "Enter");
    press("ArrowRight", "Enter");

    expect(onSelect.mock.calls).toEqual([[{ kind: "row", series: "count", row: 3 }]]);
  });

  it("picks the cell under the pointer", () => {
    const onSelect = vi.fn();
    render(chart({ onSelect }));

    fireEvent.click(plot(), { clientX: 18, clientY: 9 });

    expect(onSelect).toHaveBeenCalledWith({ kind: "row", series: "count", row: 4 });
  });

  it("lists the rows in its table", async () => {
    render(chart());

    fireEvent.click(screen.getByRole("button", { name: "Show table" }));

    expect((await screen.findByRole("grid", { name: "Readings" })).getAttribute("aria-rowcount")).toBe("6");
  });
});

describe("Heatmap over rows it cannot draw", () => {
  it("refuses a repeated cell, naming the second row and dropping none in silence", () => {
    const onProblem = vi.fn();
    const message = 'Row 5, column "hour" repeats a cell already given';

    render(chart({ onProblem }, tableOf([...ROWS, { hour: "9h", day: "Mon", count: 7 }])));

    expect(screen.getByRole("status").textContent).toBe(`These rows cannot be drawn — ${message}`);
    expect(drawn.contents).toHaveLength(0);
    expect(onProblem).toHaveBeenCalledWith({ kind: "repeated_cell", row: 5, column: "hour", message });
  });

  it("refuses a grid too large to draw instead of freezing", () => {
    const onProblem = vi.fn();
    const rows = Array.from({ length: 400 }, (_, step) => ({ hour: `h${step}`, day: `d${step}`, count: 1 }));

    render(chart({ onProblem }, tableOf(rows)));

    expect(screen.getByRole("status").textContent).toContain("more cells than can be drawn");
    expect(drawn.contents).toHaveLength(0);
    expect(onProblem).toHaveBeenCalledWith(expect.objectContaining({ kind: "too_many_cells" }));
  });
});

describe("Heatmap over a live source", () => {
  it("keeps the cell being read by its column and row while older rows leave", () => {
    const table = new LiveTable({ columns: COLUMNS, maxRows: 3, schedule: (run) => (run(), () => {}) });
    table.open();
    table.append([ROWS[0]!, ROWS[1]!, ROWS[3]!]);
    render(chart({}, table));
    press("ArrowRight", "ArrowDown");

    act(() => table.append([{ hour: "11h", day: "Wed", count: 2 }]));

    expect(detail()!.textContent).toContain("9h");
    expect(detail()!.textContent).toContain("day Tue3");
  });
});
