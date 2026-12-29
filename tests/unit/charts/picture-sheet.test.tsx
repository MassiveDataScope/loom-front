import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PictureSheet } from "../../../src/charts/picture-sheet";
import { SwatchInk } from "../../../src/charts/picture-swatch";
import { RecordingCanvas } from "../../support/recording-canvas";

let canvas: RecordingCanvas;

beforeEach(() => {
  canvas = RecordingCanvas.install();
});
afterEach(() => vi.restoreAllMocks());

/** A sheet 400 pixels wide inside its margins of 12, with every kind of text on it. */
class Sheet {
  static compose(direction: "ltr" | "rtl"): Promise<Blob> {
    const style = { direction, fontSize: "10px", color: "black" } as CSSStyleDeclaration;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 32 12");
    return new PictureSheet(
      {
        above: [{ text: "title", style }],
        surfaces: [Object.assign(document.createElement("canvas"), { width: 400, height: 200 })],
        entries: [
          { text: "one", style, swatch: new SwatchInk(svg) },
          { text: "two", style, swatch: new SwatchInk(svg) },
        ],
        below: [{ text: "note", style }],
        ground: "white",
      },
      1,
    ).compose();
  }

  /** Where each text was anchored across, and how it was written. */
  static texts(): [unknown, unknown, string][] {
    return canvas.of("fillText").map(({ args, writing }) => [args[0], args[1], writing]);
  }
}

describe("the writing direction of a picture", () => {
  it("starts every text and sample on the left", async () => {
    await Sheet.compose("ltr");

    expect(Sheet.texts()).toEqual([
      ["title", 12, "ltr start"],
      ["one", 50, "ltr start"],
      ["two", 128, "ltr start"],
      ["note", 12, "ltr start"],
    ]);
    expect(canvas.of("translate").map(({ args }) => args[0])).toEqual([12, 90]);
  });

  it("mirrors them in a right-to-left chart", async () => {
    await Sheet.compose("rtl");

    expect(Sheet.texts()).toEqual([
      ["title", 412, "rtl start"],
      ["one", 374, "rtl start"],
      ["two", 296, "rtl start"],
      ["note", 412, "rtl start"],
    ]);
    expect(canvas.of("translate").map(({ args }) => args[0])).toEqual([380, 302]);
  });
});
