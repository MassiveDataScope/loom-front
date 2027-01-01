import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CHART_LABELS, StateTimeline, type ChartState, type StateTimelineProps } from "../../../src/charts";
import type { PlotContent, PlotScales, PlotSize } from "../../../src/charts/engine/canvas-plot";
import type { PlotTiles } from "../../../src/charts/engine/shape-painter";
import { JsonTable, LiveTable, type JsonColumn, type JsonRow, type TabularSource } from "../../../src/data";
import { stubJsdomLayout } from "../../support/jsdom-layout";

const ZERO = Date.UTC(2026, 0, 1);
const MINUTE = 60_000;
const drawn = vi.hoisted(() => ({ contents: [] as PlotContent[] }));

/** jsdom has no canvas: the drawing is recorded; a minute falls ten pixels along, and a row ten pixels down. */
vi.mock("../../../src/charts/engine/canvas-plot", () => ({
  CanvasPlot: class {
    private readonly onScales: (scales: PlotScales) => void;
    constructor(_host: HTMLElement, _label: string, onScales: (scales: PlotScales) => void) {
      this.onScales = onScales;
    }
    clear() {}
    draw(content: PlotContent) {
      drawn.contents.push(content);
      const zero = Date.UTC(2026, 0, 1);
      this.onScales({
        x: (value) => (value - zero) / 6000,
        y: (value) => value * 10,
        xValueAt: (pixel) => pixel * 6000 + zero,
        width: 400,
      });
    }
    destroy() {}
  },
}));

const COLUMNS: readonly JsonColumn[] = [
  { name: "job", type: "utf8" },
  { name: "began", type: "timestamp" },
  { name: "ended", type: "timestamp" },
  { name: "status", type: "utf8" },
];
const instant = (minute: number) => new Date(ZERO + minute * MINUTE).toISOString();
const row = (job: string | null, began: number | null, ended: number | null, status: string): JsonRow => ({
  job,
  began: began === null ? null : instant(began),
  ended: ended === null ? null : instant(ended),
  status,
});
const ROWS: readonly JsonRow[] = [
  row("etl", 0, 10, "ok"),
  row("etl", 5, 20, "failed"),
  row("api", 2, 4, "ok"),
  row("etl", 20, null, "running"),
  row("api", 8, 8, "weird"),
  row("api", 30, 25, "ok"),
  row(null, 1, 2, "ok"),
];
const STATES: readonly ChartState[] = [
  { value: "ok", label: "Succeeded", tone: "success", texture: "solid" },
  { value: "failed", label: "Failed", tone: "danger", texture: "diagonal" },
  { value: "running", label: "Running", tone: "info", texture: "dots" },
];
const NOW = ZERO + 40 * MINUTE;
const labels = DEFAULT_CHART_LABELS;

const tableOf = (rows: readonly JsonRow[] = ROWS) => {
  const table = new JsonTable({ columns: COLUMNS });
  table.open();
  table.append(rows);
  table.close("complete");
  return table;
};
const chart = (props: Partial<StateTimelineProps> = {}, source: TabularSource = tableOf()) => (
  <StateTimeline
    source={source}
    label="Runs"
    lane="job"
    start="began"
    end="ended"
    state="status"
    states={STATES}
    now={NOW}
    {...props}
  />
);
const plot = () => screen.getByRole("application", { name: "Runs" });
const press = (...keys: string[]) => keys.forEach((key) => fireEvent.keyDown(plot(), { key }));
const announced = () => screen.getByTestId("chart-announcement").textContent;
const detail = () => screen.getByTestId("chart-detail").textContent;
const latest = () => drawn.contents.at(-1)!;
const SIZE: PlotSize = { width: 600, height: 200 };
const layers = () => latest().shapes!(SIZE) as readonly PlotTiles[];
/** Each tile as its start and end in minutes and the height it sits at. */
const spansOf = (layer: PlotTiles) =>
  layer.tiles.map(({ x1, x2, y1, y2 }) => [(x1 - ZERO) / MINUTE, (x2 - ZERO) / MINUTE, (y1 + y2) / 2]);

beforeEach(() => {
  drawn.contents.length = 0;
  stubJsdomLayout();
});
afterEach(cleanup);

describe("StateTimeline drawing", () => {
  it("is not made again when only the identity of the labels changes", () => {
    const table = tableOf();
    const { rerender } = render(chart({ labels: { noData: "Nothing" } }, table));

    rerender(chart({ labels: { noData: "Nothing" } }, table));

    expect(drawn.contents).toHaveLength(1);
  });

  it("gives each lane as many heights as its overlaps need, named at their middle", () => {
    render(chart());

    expect(latest().y).toEqual([-0.5, 2.5]);
    expect(latest().rows!.places).toEqual([0.5, 2]);
    expect(latest().rows!.places.map((place) => latest().rows!.label(place))).toEqual(["etl", "api"]);
    expect(latest().rules).toEqual([1.5]);
    expect(latest().isTime).toBe(true);
  });

  it("paints each span in the tone and texture of its state, a running one up to now", () => {
    render(chart());

    const painted = layers().map((layer) => [layer.paint, layer.texture, spansOf(layer)]);

    expect(painted).toEqual([
      [
        "var(--nt-color-success)",
        "solid",
        [
          [0, 10, 0],
          [2, 4, 2],
        ],
      ],
      ["var(--nt-color-danger)", "diagonal", [[5, 20, 1]]],
      ["var(--nt-color-info)", "dots", [[20, 40, 0]]],
      ["var(--nt-color-text-muted)", "outline", [[8, 8, 2]]],
    ]);
    expect(layers().every(({ minWidth }) => minWidth === 4)).toBe(true);
  });

  it("names the states in a legend, one it was not told about by its own name", () => {
    render(chart());

    const items = within(screen.getByRole("list", { name: "Legend" })).getAllByRole("listitem");

    expect(items.map((item) => item.textContent)).toEqual(["Succeeded", "Failed", "Running", "weird"]);
  });

  it("without now, draws a running span up to the latest instant the rows hold", () => {
    render(chart({ now: undefined }));

    expect(spansOf(layers()[2]!)).toEqual([[20, 20, 0]]);
  });
});

describe("StateTimeline read span by span", () => {
  it("goes along a lane in time order, saying the state, the ends and how long", () => {
    render(chart());

    press("ArrowRight");

    expect(announced()).toBe(
      labels.announce(
        "job",
        "etl",
        "Succeeded",
        labels.spanOf(instant(0), instant(10), labels.formatDuration(600_000)),
      ),
    );
    press("ArrowRight", "ArrowRight");
    expect(detail()).toContain("Running");
    expect(detail()).toContain(labels.stillRunning);
    expect(detail()).toContain(labels.formatDuration(20 * MINUTE));
  });

  it("says a span is running without a duration when it has no now", () => {
    render(chart({ now: undefined }));

    press("End");

    expect(detail()).toContain(labels.stillRunning);
    expect(detail()).not.toContain(labels.duration);
  });

  it("goes to another lane at the span nearest in time", () => {
    render(chart());

    press("End", "ArrowDown");
    expect(detail()).toContain("weird");
    press("ArrowUp");
    expect(detail()).toContain("Failed");
  });

  it("selects the row of a span", () => {
    const onSelect = vi.fn();
    render(chart({ onSelect }));

    press("ArrowRight", "Enter");

    expect(onSelect).toHaveBeenCalledWith({ kind: "row", series: "status", row: 0 });
  });

  it("picks the span under the pointer or just beside it, and none across a blank", () => {
    const onSelect = vi.fn();
    render(chart({ onSelect }));

    fireEvent.click(plot(), { clientX: 30, clientY: 20 });
    fireEvent.click(plot(), { clientX: 84, clientY: 20 });
    fireEvent.click(plot(), { clientX: 200, clientY: 20 });

    expect(onSelect.mock.calls.map(([picked]) => (picked as { row: number }).row)).toEqual([2, 4]);
  });
});

describe("StateTimeline detail", () => {
  it("lets a long instant break before its time, never inside its date", () => {
    render(chart());

    press("ArrowRight");

    const parts = [...screen.getByTestId("chart-detail").querySelectorAll("li strong span")];
    expect(parts.map((part) => part.textContent)).toContain("2026-01-01");
  });
});

describe("StateTimeline over rows it cannot draw", () => {
  it("reports an end before its start, draws the rest and counts what it left out", () => {
    const onProblem = vi.fn();

    render(chart({ onProblem }));

    expect(onProblem).toHaveBeenCalledWith({
      kind: "end_before_start",
      row: 5,
      column: "ended",
      message: labels.endsBeforeStart(5, "ended"),
    });
    expect(screen.getByText(`${labels.endBeforeStartRows(1)}. ${labels.timelineLeftOut(1)}`)).toBeDefined();
    expect(drawn.contents.length).toBeGreaterThan(0);
  });

  it("leaves out a row with no start", () => {
    render(chart({}, tableOf([ROWS[0]!, row("etl", null, 5, "ok")])));

    expect(screen.getByText(labels.timelineLeftOut(1))).toBeDefined();
    expect(layers().flatMap(spansOf)).toEqual([[0, 10, 0]]);
  });
});

describe("StateTimeline over a live source", () => {
  it("keeps the span being read while older rows leave", () => {
    const table = new LiveTable({ columns: COLUMNS, maxRows: 3, schedule: (run) => (run(), () => {}) });
    table.open();
    table.append([ROWS[0]!, ROWS[2]!, ROWS[4]!]);
    render(chart({}, table));
    press("ArrowDown", "ArrowRight");

    act(() => table.append([row("web", 12, 14, "ok")]));

    expect(detail()).toContain("weird");
    expect(detail()).toContain("api");
  });
});
