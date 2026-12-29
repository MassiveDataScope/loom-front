import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PlotScales } from "../../src/charts/engine/canvas-plot";
import { stubJsdomLayout } from "../support/jsdom-layout";
import { Queue } from "./readme-chart-span-example";

const ROOT = join(import.meta.dirname, "..", "..");

/** jsdom has no canvas: only where values fall is answered. */
vi.mock("../../src/charts/engine/canvas-plot", () => ({
  CanvasPlot: class {
    constructor(
      _host: HTMLElement,
      _label: string,
      private readonly onScales: (scales: PlotScales) => void,
    ) {}
    draw() {
      this.onScales({ x: (value) => value, y: (value) => value, xValueAt: (pixel) => pixel, width: 200 });
    }
    clear() {}
    destroy() {}
  },
}));

beforeAll(stubJsdomLayout);
afterEach(cleanup);

describe("the README chart span example", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block =
      /<!-- readme-chart-span-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-chart-span-example:end -->/.exec(
        readme,
      )?.[1];
    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-chart-span-example.tsx"), "utf8"));
  });

  it("shows the span a person asks for, and everything again", () => {
    render(<Queue />);
    const plot = screen.getByRole("application", { name: "Jobs waiting by minute" });

    fireEvent.keyDown(plot, { key: "Home" });
    fireEvent.keyDown(plot, { key: "ArrowRight", shiftKey: true });
    fireEvent.keyDown(plot, { key: "ArrowRight", shiftKey: true });
    fireEvent.keyDown(plot, { key: "Enter" });
    expect(screen.getByText("Minutes 0 to 2")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.queryByText(/^Minutes/)).toBeNull();
  });
});
