import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BarChart,
  Heatmap,
  LineChart,
  RangeChart,
  ScatterChart,
  StateTimeline,
  type ChartSelection,
} from "../../../src/charts";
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
      this.onScales({ x: (value) => value, y: (value) => value, xValueAt: (pixel) => pixel, width: 400 });
    }
    destroy() {}
  },
}));

/** The same start of 300 characters: what is shown of both is alike, what they are is not. */
const LONG_A = `${"n".repeat(300)}a`;
const LONG_B = `${"n".repeat(300)}b`;
const SHORTENED = `${"n".repeat(256)}…`;

/** 11:00 and 12:00 UTC are 13:00 and 14:00 in Madrid in July. */
const ONE = "1 jul 2026, 13:00:00";
const TWO = "1 jul 2026, 14:00:00";
const SIZE: PlotSize = { width: 600, height: 200 };

/** Rows as a product in Madrid that reads Spanish declares them. */
class Madrid {
  static tableOf(columns: readonly JsonColumn[], rows: readonly JsonRow[]): JsonTable {
    const table = new JsonTable({ columns, locale: "es-ES", timeZone: "Europe/Madrid" });
    table.open();
    table.append(rows);
    table.close("complete");
    return table;
  }

  static readings(): JsonTable {
    return Madrid.tableOf(
      [
        { name: "at", type: "timestamp" },
        { name: "mid", type: "decimal" },
        { name: "low", type: "decimal" },
        { name: "high", type: "decimal" },
        { name: "place", type: "utf8" },
      ],
      [
        { at: "2026-07-01T11:00:00Z", mid: "1.50", low: "0.50", high: "2.50", place: LONG_A },
        { at: "2026-07-01T12:00:00Z", mid: "3.25", low: "2.25", high: "4.25", place: LONG_B },
      ],
    );
  }
}

/** The chart on screen: the keys it takes and what it says and draws. */
class Shown {
  static press(key: string, shiftKey = false): void {
    fireEvent.keyDown(screen.getByRole("application", { name: "Readings" }), { key, shiftKey });
  }

  static get announced(): string {
    return screen.getByTestId("chart-announcement").textContent;
  }

  static get detail(): string {
    return screen.getByTestId("chart-detail").textContent;
  }

  static get drawing(): PlotContent {
    return drawn.contents.at(-1)!;
  }

  /** What is heard and seen on reading the first point. */
  static first(chart: ReactElement): { heard: string; seen: string } {
    render(chart);
    Shown.press("Home");
    return { heard: Shown.announced, seen: Shown.detail };
  }
}

beforeEach(() => {
  drawn.contents.length = 0;
  stubJsdomLayout();
});
afterEach(cleanup);

describe("readings in the source's language and zone", () => {
  it("reads a line's instant and value", () => {
    const { heard, seen } = Shown.first(
      <LineChart source={Madrid.readings()} label="Readings" x="at" series={[{ column: "mid", label: "Mid" }]} />,
    );

    for (const text of [heard, seen]) {
      expect(text).toContain(ONE);
      expect(text).toContain("1,50");
    }
  });

  it("names a bar's category and value", () => {
    const { heard, seen } = Shown.first(
      <BarChart source={Madrid.readings()} label="Readings" category="at" series={[{ column: "mid", label: "Mid" }]} />,
    );

    expect(Shown.drawing.categories?.label(0)).toBe(ONE);
    for (const text of [heard, seen]) {
      expect(text).toContain(ONE);
      expect(text).toContain("1,50");
    }
  });

  it("reads a range's instant, typical value and extremes", () => {
    const { heard, seen } = Shown.first(
      <RangeChart source={Madrid.readings()} label="Readings" x="at" typical="mid" min="low" max="high" />,
    );

    for (const text of [heard, seen]) {
      for (const shown of [ONE, "1,50", "0,50", "2,50"]) expect(text).toContain(shown);
    }
  });

  it("says the ends of a span being marked", () => {
    render(
      <LineChart
        source={Madrid.readings()}
        label="Readings"
        x="at"
        series={[{ column: "mid", label: "Mid" }]}
        onSpanChange={() => {}}
      />,
    );
    Shown.press("Home");
    Shown.press("ArrowRight", true);

    expect(Shown.announced).toContain(ONE);
    expect(Shown.announced).toContain(TWO);
  });

  it("reads a scatter's point and names its groups as shown, keeping apart those alike", () => {
    const onSelect = vi.fn<(selection: ChartSelection) => void>();
    const { heard, seen } = Shown.first(
      <ScatterChart source={Madrid.readings()} label="Readings" x="at" y="mid" group="place" onSelect={onSelect} />,
    );
    Shown.press("Enter");

    for (const text of [heard, seen]) {
      for (const shown of [ONE, "1,50", SHORTENED]) expect(text).toContain(shown);
      expect(text).not.toContain(LONG_A);
    }
    expect(Shown.drawing.shapes?.(SIZE)).toHaveLength(2);
    expect(onSelect).toHaveBeenCalledWith({ kind: "row", series: LONG_A, row: 0 });
  });

  it("names a heatmap's cells and value as shown, keeping apart those alike", () => {
    const columns: readonly JsonColumn[] = [
      { name: "at", type: "timestamp" },
      { name: "place", type: "utf8" },
      { name: "count", type: "decimal" },
    ];
    const at = "2026-07-01T11:00:00Z";
    const source = Madrid.tableOf(columns, [
      { at, place: LONG_A, count: "1.50" },
      { at, place: LONG_B, count: "2.50" },
    ]);

    const { heard, seen } = Shown.first(<Heatmap source={source} label="Readings" x="at" y="place" value="count" />);

    expect(screen.queryByRole("alert")).toBeNull();
    expect(Shown.drawing.categories?.label(0)).toBe(ONE);
    expect([0, 1].map((row) => Shown.drawing.rows?.label(row))).toEqual([SHORTENED, SHORTENED]);
    for (const text of [heard, seen]) {
      for (const shown of [ONE, "1,50", SHORTENED]) expect(text).toContain(shown);
      expect(text).not.toContain(LONG_A);
    }
    Shown.press("ArrowDown");
    expect(Shown.announced).toContain("2,50");
  });

  it("names a timeline's lanes and instants as shown, keeping apart those alike", () => {
    const columns: readonly JsonColumn[] = [
      { name: "job", type: "utf8" },
      { name: "began", type: "timestamp" },
      { name: "ended", type: "timestamp" },
      { name: "status", type: "utf8" },
    ];
    const span = { began: "2026-07-01T11:00:00Z", ended: "2026-07-01T12:00:00Z", status: "ok" };
    const source = Madrid.tableOf(columns, [
      { job: LONG_A, ...span },
      { job: LONG_B, ...span },
    ]);

    const { heard, seen } = Shown.first(
      <StateTimeline
        source={source}
        label="Readings"
        lane="job"
        start="began"
        end="ended"
        state="status"
        states={[]}
      />,
    );

    const { places, label } = Shown.drawing.rows!;
    expect(places.map(label)).toEqual([SHORTENED, SHORTENED]);
    for (const text of [heard, seen]) {
      for (const shown of [ONE, TWO, SHORTENED]) expect(text).toContain(shown);
      expect(text).not.toContain(LONG_A);
    }
  });
});
