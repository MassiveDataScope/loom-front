import { describe, expect, it } from "vitest";
import { ChartKeys } from "../../../src/charts/chart-keys";

const keys = new ChartKeys(5, 3);
const at = (position: number, series = 0) => ({ position, series });

describe("ChartKeys", () => {
  it("moves along the points and stops at the ends", () => {
    expect(keys.read("ArrowRight", at(1))).toEqual({ kind: "move", position: 2, series: 0 });
    expect(keys.read("ArrowRight", at(4))).toEqual({ kind: "move", position: 4, series: 0 });
    expect(keys.read("ArrowLeft", at(0))).toEqual({ kind: "move", position: 0, series: 0 });
    expect(keys.read("Home", at(3, 2))).toEqual({ kind: "move", position: 0, series: 2 });
    expect(keys.read("End", at(3))).toEqual({ kind: "move", position: 4, series: 0 });
  });

  it("changes series with up and down", () => {
    expect(keys.read("ArrowDown", at(1, 1))).toEqual({ kind: "move", position: 1, series: 2 });
    expect(keys.read("ArrowDown", at(1, 2))).toEqual({ kind: "move", position: 1, series: 2 });
    expect(keys.read("ArrowUp", at(1, 0))).toEqual({ kind: "move", position: 1, series: 0 });
  });

  it("starts at the first point going forwards and at the last going back", () => {
    expect(keys.read("ArrowRight", undefined)).toEqual({ kind: "move", position: 0, series: 0 });
    expect(keys.read("ArrowLeft", undefined)).toEqual({ kind: "move", position: 4, series: 0 });
  });

  it("goes one point back, and to either end from nowhere", () => {
    expect(keys.read("ArrowLeft", at(3, 1))).toEqual({ kind: "move", position: 2, series: 1 });
    expect(keys.read("Home", undefined)).toEqual({ kind: "move", position: 0, series: 0 });
    expect(keys.read("End", undefined)).toEqual({ kind: "move", position: 4, series: 0 });
  });

  it("selects and closes only when on a point, and ignores other keys and an empty chart", () => {
    expect(keys.read("Enter", at(1))).toEqual({ kind: "select" });
    expect(keys.read(" ", at(1))).toEqual({ kind: "select" });
    expect(keys.read("Escape", at(1))).toEqual({ kind: "close" });
    expect(keys.read("Enter", undefined)).toBeUndefined();
    expect(keys.read("Escape", undefined)).toBeUndefined();
    expect(keys.read("a", at(1))).toBeUndefined();
    expect(new ChartKeys(0, 1).read("ArrowRight", undefined)).toBeUndefined();
  });
});
