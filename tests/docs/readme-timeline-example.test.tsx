import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PlotScales } from "../../src/charts/engine/canvas-plot";
import { stubJsdomLayout } from "../support/jsdom-layout";
import { Documentation } from "../support/documentation";
import { Jobs } from "./readme-timeline-example";

/** jsdom has no canvas: x and y map to themselves and nothing is drawn. */
vi.mock("../../src/charts/engine/canvas-plot", () => ({
  CanvasPlot: class {
    private readonly onScales: (scales: PlotScales) => void;
    constructor(_host: HTMLElement, _label: string, onScales: (scales: PlotScales) => void) {
      this.onScales = onScales;
    }
    clear() {}
    draw() {
      this.onScales({ x: (value) => value, y: (value) => value, xValueAt: (pixel) => pixel, width: 200 });
    }
    destroy() {}
  },
}));

beforeAll(stubJsdomLayout);
afterEach(cleanup);

describe("the documented timeline example", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-timeline-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-timeline-example.tsx"), "utf8"),
    );
  });

  it("names the states the product describes and says how long a job has been running", () => {
    render(<Jobs now={new Date("2026-07-01T10:45:00Z")} />);
    expect(screen.getByText("Succeeded")).toBeTruthy();
    const plot = screen.getByRole("application", { name: "Jobs this morning" });
    for (const key of ["ArrowRight", "ArrowRight"]) fireEvent.keyDown(plot, { key });

    expect(screen.getAllByText("Still running").length).toBeGreaterThan(0);
    expect(screen.getAllByText("15 min").length).toBeGreaterThan(0);
  });
});
