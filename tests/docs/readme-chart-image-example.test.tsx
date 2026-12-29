import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PlotScales } from "../../src/charts/engine/canvas-plot";
import { stubJsdomLayout } from "../support/jsdom-layout";
import { RecordingCanvas } from "../support/recording-canvas";
import { Documentation } from "../support/documentation";
import { Orders } from "./readme-chart-image-example";

/** jsdom has no canvas: the engine leaves an empty one in its host. */
vi.mock("../../src/charts/engine/canvas-plot", () => ({
  CanvasPlot: class {
    constructor(
      private readonly host: HTMLElement,
      _label: string,
      private readonly onScales: (scales: PlotScales) => void,
    ) {}
    draw() {
      this.host.replaceChildren(document.createElement("canvas"));
      this.onScales({ x: (value) => value, y: (value) => value, xValueAt: (pixel) => pixel, width: 200 });
    }
    redraw() {}
    clear() {}
    destroy() {}
  },
}));

beforeAll(stubJsdomLayout);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the documented chart image example", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-chart-image-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-chart-image-example.tsx"), "utf8"),
    );
  });

  it("hands the product the chart as a PNG", async () => {
    RecordingCanvas.install();
    const images: Blob[] = [];
    render(<Orders onImage={(png) => images.push(png)} />);

    fireEvent.click(screen.getByRole("button", { name: "Save image" }));

    await waitFor(() => expect(images.map(({ type }) => type)).toEqual(["image/png"]));
  });
});
