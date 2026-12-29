import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SwatchInk } from "../../../src/charts/picture-swatch";
import { RecordingCanvas } from "../../support/recording-canvas";

let canvas: RecordingCanvas;

beforeEach(() => {
  canvas = RecordingCanvas.install();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** A sample on screen, painted on the canvas. */
class Sample {
  static paint(shapes: ReactNode): void {
    const { container } = render(<svg viewBox="0 0 32 12">{shapes}</svg>);
    const context = document.createElement("canvas").getContext("2d")!;
    new SwatchInk(container.querySelector("svg")!).paint(context, 0, 0);
  }

  /** jsdom computes `none` as a clear colour, which paints nothing either. */
  static coloursOf(op: "fill" | "stroke"): string[] {
    return canvas
      .of(op)
      .map(({ style }) => style)
      .filter((style) => style !== "rgba(0, 0, 0, 0)");
  }
}

describe("a sample of the legend on a canvas", () => {
  it("draws each shape in the colours it has on screen", () => {
    Sample.paint(
      <>
        <rect width="32" height="12" style={{ fill: "red", stroke: "blue" }} />
        <line x1="0" y1="6" x2="32" y2="6" style={{ stroke: "green" }} />
        <polygon points="1,1 5,1 3,5" style={{ fill: "black" }} />
        <circle cx="4" cy="4" r="1" style={{ fill: "white" }} />
      </>,
    );

    expect(Sample.coloursOf("fill")).toEqual(["rgb(255, 0, 0)", "rgb(0, 0, 0)", "rgb(255, 255, 255)"]);
    expect(Sample.coloursOf("stroke")).toEqual(["rgb(0, 0, 255)", "rgb(0, 128, 0)"]);
  });

  it("leaves out what the screen hides, and what has no colour", () => {
    Sample.paint(
      <>
        <rect width="32" height="12" style={{ fill: "none" }} />
        <g style={{ display: "none" }}>
          <line x2="32" style={{ stroke: "green" }} />
        </g>
      </>,
    );

    expect(Sample.coloursOf("fill")).toEqual([]);
    expect(Sample.coloursOf("stroke")).toEqual([]);
  });
});
