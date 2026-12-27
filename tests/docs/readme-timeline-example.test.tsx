import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PlotScales } from "../../src/charts/engine/canvas-plot";
import { stubJsdomLayout } from "../support/jsdom-layout";
import { Jobs } from "./readme-timeline-example";

const ROOT = join(import.meta.dirname, "..", "..");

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

describe("the README timeline example", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block =
      /<!-- readme-timeline-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-timeline-example:end -->/.exec(
        readme,
      )?.[1];
    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-timeline-example.tsx"), "utf8"));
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
