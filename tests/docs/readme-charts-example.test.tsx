import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PlotScales } from "../../src/charts/engine/canvas-plot";
import { stubJsdomLayout } from "../support/jsdom-layout";
import { Latency } from "./readme-charts-example";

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

describe("the README charts example", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block =
      /<!-- readme-charts-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-charts-example:end -->/.exec(
        readme,
      )?.[1];
    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-charts-example.tsx"), "utf8"));
  });

  it("tells the product which row of the source was picked, and marks it", () => {
    const { container } = render(<Latency />);
    const plot = screen.getByRole("application", { name: "Response time by hour" });
    for (const key of ["ArrowRight", "ArrowRight", "Enter"]) fireEvent.keyDown(plot, { key });

    expect(screen.getByText("Picked: 2026-07-01T11:00:00Z")).toBeTruthy();
    expect(container.querySelectorAll('[data-marker="selected"]')).toHaveLength(1);
  });
});
