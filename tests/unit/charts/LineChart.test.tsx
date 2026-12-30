import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LineChart, type ChartSeries } from "../../../src/charts";
import type { PlotContent, PlotScales } from "../../../src/charts/engine/canvas-plot";
import { ApiError } from "../../../src/core";
import { JsonTable, LiveTable, type JsonColumn, type JsonRow } from "../../../src/data";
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
      this.onScales({ x: (value) => value, y: (value) => value, xValueAt: (pixel) => pixel, width: 20 });
    }
    destroy() {}
  },
}));

const COLUMNS: readonly JsonColumn[] = [
  { name: "step", type: "int64" },
  { name: "a", type: "float64" },
  { name: "b", type: "float64" },
];
const TWO: readonly ChartSeries[] = [
  { column: "a", label: "Alpha" },
  { column: "b", label: "Beta" },
];
const ROWS: readonly JsonRow[] = [
  { step: 0, a: 1.5, b: 10 },
  { step: 10, a: null, b: 20 },
  { step: 20, a: 3, b: 30 },
];
const GOAL = [{ label: "Goal", value: 25 }];

const tableOf = (rows: readonly JsonRow[] = ROWS, isDone = true) => {
  const table = new JsonTable({ columns: COLUMNS });
  table.open();
  table.append(rows);
  if (isDone) table.close("complete");
  return table;
};
const plot = () => screen.getByRole("application", { name: "Readings" });
const press = (key: string) => fireEvent.keyDown(plot(), { key });
const announced = () => screen.getByTestId("chart-announcement").textContent;
const detail = () => screen.queryByTestId("chart-detail");
const latest = () => drawn.contents.at(-1)!;

beforeEach(() => {
  drawn.contents.length = 0;
  stubJsdomLayout();
});
afterEach(cleanup);

describe("LineChart drawing", () => {
  it("draws one line per series, with gaps for nulls and a rule per reference", () => {
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} references={GOAL} />);

    const lines = latest().lines(800);
    expect(lines.map((line) => line.points.map((point) => point.y))).toEqual([
      [1.5, null, 3],
      [10, 20, 30],
    ]);
    expect(lines[0]!.dash).not.toBe(lines[1]!.dash);
    expect(latest().rules).toEqual([25]);
    expect(latest().y).toEqual([1.5, 30]);
  });

  it("leaves only what a pixel can show of a long series", () => {
    const rows = Array.from({ length: 5000 }, (_, step) => ({ step, a: step % 7, b: 1 }));
    render(<LineChart source={tableOf(rows)} label="Readings" x="step" series={TWO} />);

    expect(latest().lines(100)[0]!.points.length).toBeLessThanOrEqual(505);
  });

  it("does not redraw when only the point being read changes", () => {
    render(<LineChart source={tableOf()} label="Readings" x="step" series={[...TWO]} />);
    const count = drawn.contents.length;

    press("ArrowRight");
    press("ArrowRight");

    expect(drawn.contents).toHaveLength(count);
  });
});

describe("LineChart keyboard", () => {
  it("is one tab stop named by its label", () => {
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} />);

    expect(plot().tabIndex).toBe(0);
    expect(plot().querySelectorAll('[tabindex="0"], button, a')).toHaveLength(0);
  });

  it("walks the points and the series, announcing each value exactly", () => {
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} />);
    expect(announced()).toBe("");

    press("ArrowRight");
    expect(announced()).toBe("step 0. Alpha: 1.5");
    press("ArrowRight");
    expect(announced()).toBe("step 10. Alpha: NULL");
    press("ArrowDown");
    expect(announced()).toBe("step 10. Beta: 20");
    press("End");
    expect(announced()).toBe("step 20. Beta: 30");
    press("Home");
    expect(announced()).toBe("step 0. Beta: 10");
  });

  it("leaves the browser its shortcuts", () => {
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} />);

    for (const modifier of ["altKey", "ctrlKey", "metaKey"]) {
      expect(fireEvent.keyDown(plot(), { key: "ArrowLeft", [modifier]: true })).toBe(true);
    }

    expect(detail()).toBeNull();
  });

  it("selects with Enter and Space, and closes the detail with Escape", () => {
    const onSelect = vi.fn();
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} onSelect={onSelect} />);

    press("End");
    press("Enter");
    press("ArrowDown");
    press(" ");

    expect(onSelect.mock.calls).toEqual([
      [{ kind: "row", series: "a", row: 2 }],
      [{ kind: "row", series: "b", row: 2 }],
    ]);
    press("Escape");
    expect(detail()).toBeNull();
  });
});

describe("LineChart detail and legend", () => {
  it("shows every series at that x, and the references", () => {
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} references={GOAL} />);

    press("End");

    const text = detail()!.textContent;
    for (const part of ["step", "20", "Alpha", "3", "Beta", "30", "Goal", "25"]) expect(text).toContain(part);
  });

  it("follows the pointer to the nearest x, and leaves with the mouse", () => {
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} />);

    fireEvent.pointerMove(plot(), { clientX: 12, clientY: 0, pointerType: "mouse" });
    expect(detail()!.textContent).toContain("20");
    fireEvent.pointerLeave(plot(), { pointerType: "mouse" });
    expect(detail()).toBeNull();
  });

  it("selects the series nearest the click", () => {
    const onSelect = vi.fn();
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} onSelect={onSelect} />);

    fireEvent.click(plot(), { clientX: 19, clientY: 28 });

    expect(onSelect).toHaveBeenCalledWith({ kind: "row", series: "b", row: 2 });
    expect(detail()).not.toBeNull();
  });

  it("samples a reference line in the text colour it is drawn with", () => {
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} references={GOAL} />);

    const item = within(screen.getByRole("list", { name: "Legend" })).getByText(/Goal/);
    expect(item.querySelector("svg")!.style.getPropertyValue("--nt-chart-paint")).toBe("var(--nt-color-text)");
  });

  it("has a legend only for two series or more, or a reference line", () => {
    const table = tableOf();
    const { rerender } = render(<LineChart source={table} label="Readings" x="step" series={[TWO[0]!]} />);
    expect(screen.queryByRole("list", { name: "Legend" })).toBeNull();

    rerender(<LineChart source={table} label="Readings" x="step" series={TWO} />);
    const legend = screen.getByRole("list", { name: "Legend" });
    expect(
      within(legend)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Alpha", "Beta"]);
  });

  it("marks the selection it is given", () => {
    const selection = { kind: "row", series: "b", row: 2 } as const;
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} selection={selection} />);

    const marker = plot().querySelector<HTMLElement>('[data-marker="selected"]')!;
    expect([marker.style.left, marker.style.top]).toEqual(["20px", "30px"]);
  });
});

describe("LineChart with a live source", () => {
  it("stays on the same row while old rows leave, and announces nothing that arrives", () => {
    let frame: () => void = () => {};
    const table = new LiveTable({
      columns: COLUMNS,
      maxRows: 3,
      schedule: (callback) => {
        frame = callback;
        return () => {};
      },
    });
    table.open();
    table.append(ROWS);
    act(() => frame());
    const onSelect = vi.fn();
    render(<LineChart source={table} label="Readings" x="step" series={TWO} onSelect={onSelect} />);
    press("End");
    press("ArrowLeft");
    const read = announced();

    act(() => {
      table.append([{ step: 30, a: 4, b: 40 }]);
      frame();
    });

    expect(announced()).toBe(read);
    expect(detail()!.textContent).toContain("10");
    press("Enter");
    expect(onSelect).toHaveBeenCalledWith({ kind: "row", series: "a", row: 0 });
    expect(screen.queryAllByRole("status")).toEqual([]);
  });
});

describe("LineChart states", () => {
  const chartOf = (source: JsonTable) => <LineChart source={source} label="Readings" x="step" series={TWO} />;

  it("says it has not started, is running, or answered nothing", () => {
    const table = new JsonTable({ columns: COLUMNS });
    render(chartOf(table));
    screen.getByText("No data yet");
    expect(plot().tabIndex).toBe(-1);
    expect(screen.queryByRole("button", { name: "Show table" })).toBeNull();

    act(() => table.open());
    screen.getByRole("progressbar", { name: "Loading data" });

    act(() => table.close("complete"));
    screen.getByText("There is no data to draw");
  });

  it("says why the drawing is not the whole answer", () => {
    const table = tableOf(ROWS, false);
    render(chartOf(table));

    act(() => table.fail(ApiError.fromClientFailure("network_error", "Lost the connection")));

    expect(screen.getByRole("status").textContent).toContain("Lost the connection");
    expect(drawn.contents.length).toBeGreaterThan(0);
  });

  it("keeps the previous drawing, dimmed, while another result loads", () => {
    const table = tableOf();
    render(chartOf(table));
    const count = drawn.contents.length;

    act(() => {
      table.reset();
      table.open();
    });

    expect(drawn.contents).toHaveLength(count);
    expect(plot().dataset.stale).toBe("true");
    press("ArrowRight");
    expect(detail()).toBeNull();
  });

  it("replaces every text of its own", () => {
    render(
      <LineChart
        source={new JsonTable({ columns: COLUMNS })}
        label="Readings"
        x="step"
        series={TWO}
        labels={{ idle: "Aún sin datos" }}
      />,
    );

    expect(screen.getByText("Aún sin datos")).toBeDefined();
  });
});

describe("LineChart busy state", () => {
  it("is busy only until something is drawn, or while what is drawn is from before", () => {
    const table = new JsonTable({ columns: COLUMNS });
    table.open();
    render(<LineChart source={table} label="Readings" x="step" series={TWO} />);
    expect(plot().getAttribute("aria-busy")).toBe("true");

    act(() => table.append(ROWS));
    expect(plot().getAttribute("aria-busy")).toBe("false");

    act(() => {
      table.reset();
      table.open();
    });
    expect(plot().getAttribute("aria-busy")).toBe("true");
  });
});

describe("LineChart pointer and keyboard together", () => {
  const leave = () => fireEvent.pointerLeave(plot(), { pointerType: "mouse" });

  it("keeps what the keyboard is reading when a resting pointer leaves", () => {
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} />);

    press("ArrowRight");
    leave();

    expect(detail()).not.toBeNull();
    expect(announced()).toBe("step 0. Alpha: 1.5");
  });

  it("closes on leaving what the pointer opened, after the keyboard too", () => {
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} />);

    press("ArrowRight");
    fireEvent.pointerMove(plot(), { clientX: 12, clientY: 0, pointerType: "mouse" });
    leave();

    expect(detail()).toBeNull();
  });
});

describe("LineChart time axis", () => {
  it("formats a time axis in the reader's language unless a format is given", () => {
    const table = new JsonTable({
      columns: [
        { name: "at", type: "timestamp" },
        { name: "a", type: "float64" },
      ],
    });
    table.open();
    table.append([
      { at: "2026-12-01T00:00:00Z", a: 1 },
      { at: "2026-12-03T00:00:00Z", a: 2 },
    ]);
    const series = [TWO[0]!];
    const { rerender } = render(<LineChart source={table} label="Readings" x="at" series={series} />);
    expect(latest().formatTime?.(new Date("2026-12-02T12:00:00Z"))).toContain("12:00");

    rerender(<LineChart source={table} label="Readings" x="at" series={series} labels={{ formatTime: () => "t" }} />);
    expect(latest().formatTime?.(new Date(0))).toBe("t");
  });
});

describe("LineChart table", () => {
  it("opens the same rows as a table, on demand", async () => {
    render(<LineChart source={tableOf()} label="Readings" x="step" series={TWO} references={GOAL} />);
    expect(screen.queryByRole("grid")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Show table" }));

    const grid = await screen.findByRole("grid", { name: "Readings" });
    expect(grid.getAttribute("aria-rowcount")).toBe("4");
    expect(screen.getByTestId("chart-table").textContent).toContain("Goal: 25");
    fireEvent.click(screen.getByRole("button", { name: "Hide table" }));
    expect(screen.queryByRole("grid")).toBeNull();
  });
});
