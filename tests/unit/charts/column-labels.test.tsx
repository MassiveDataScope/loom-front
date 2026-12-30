import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Heatmap, Histogram, LineChart, ScatterChart, StateTimeline } from "../../../src/charts";
import type { PlotScales } from "../../../src/charts/engine/canvas-plot";
import { JsonTable } from "../../../src/data";
import { stubJsdomLayout } from "../../support/jsdom-layout";

/** jsdom has no canvas: x and y map to themselves. */
vi.mock("../../../src/charts/engine/canvas-plot", () => ({
  CanvasPlot: class {
    private readonly onScales: (scales: PlotScales) => void;
    constructor(_host: HTMLElement, _label: string, onScales: (scales: PlotScales) => void) {
      this.onScales = onScales;
    }
    clear() {}
    draw() {
      this.onScales({ x: (value) => value, y: (value) => value, xValueAt: (pixel) => pixel, width: 400 });
    }
    destroy() {}
  },
}));

const source = new JsonTable({
  columns: [
    { name: "began", type: "timestamp", label: "Start of run" },
    { name: "ended", type: "timestamp" },
    { name: "job", type: "utf8", label: "Job name" },
    { name: "status", type: "utf8", label: "Outcome" },
    { name: "took", type: "float64", label: "Minutes taken" },
  ],
});
source.open();
source.append([{ began: "2026-01-01T00:00:00Z", ended: "2026-01-01T00:10:00Z", job: "etl", status: "ok", took: 10 }]);
source.close("complete");

class Read {
  /** What is heard and seen on reading the first element. */
  static first(chart: ReactElement): string[] {
    render(chart);
    fireEvent.keyDown(screen.getByRole("application", { name: "Runs" }), { key: "Home" });
    return [screen.getByTestId("chart-announcement").textContent, screen.getByTestId("chart-detail").textContent];
  }
}

beforeEach(stubJsdomLayout);
afterEach(cleanup);

describe("a column with a label", () => {
  it.each([
    [
      "a line chart",
      <LineChart source={source} label="Runs" x="began" series={[{ column: "took", label: "Took" }]} />,
      ["Start of run"],
    ],
    [
      "a scatter chart",
      <ScatterChart source={source} label="Runs" x="began" y="took" />,
      ["Start of run", "Minutes taken"],
    ],
    ["a heatmap", <Heatmap source={source} label="Runs" x="job" y="status" value="took" />, ["Job name", "Outcome ok"]],
    [
      "a state timeline",
      <StateTimeline source={source} label="Runs" lane="job" start="began" end="ended" state="status" states={[]} />,
      ["Job name"],
    ],
    ["a histogram", <Histogram source={source} label="Runs" value="took" />, ["Minutes taken"]],
  ])("is read by that label in %s", (_chart, chart, titles) => {
    for (const text of Read.first(chart)) {
      for (const title of titles) expect(text).toContain(title);
    }
  });

  it("names the state in the detail of a span", () => {
    const [, seen] = Read.first(
      <StateTimeline source={source} label="Runs" lane="job" start="began" end="ended" state="status" states={[]} />,
    );

    expect(seen).toContain("Outcome");
  });

  it("heads the intervals of a histogram and the table of the same rows", async () => {
    render(<Histogram source={source} label="Runs" value="took" />);
    fireEvent.click(screen.getByRole("button", { name: "Show table" }));

    const intervals = screen.getByRole("table", { name: "Intervals" });
    expect(within(intervals).getByRole("columnheader", { name: "Minutes taken" })).toBeTruthy();
    const rows = await screen.findByRole("grid", { name: "Runs" });
    expect(within(rows).getByRole("columnheader", { name: "Job name" })).toBeTruthy();
  });
});
