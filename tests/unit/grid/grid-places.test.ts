import { describe, expect, it } from "vitest";
import { GridPlaces, HEADER_ROW } from "../../../src/grid/grid-places.js";

/** Ten rows held after five have left, three columns. */
const places = new GridPlaces(5, 10, 3);
const onCell = { row: 4, column: 1 };
const onHeader = { row: HEADER_ROW, column: 1 };

describe("GridPlaces", () => {
  const press = (key: string, modifiers: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean } = {}) => ({
    key,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    ...modifiers,
  });

  it("translates a row between its place in the whole result and among those held; the header stays", () => {
    expect(places.toHeld({ row: 7, column: 1 })).toEqual({ row: 2, column: 1 });
    expect(places.toHeld({ row: 2, column: 1 })).toEqual({ row: 0, column: 1 });
    expect(places.toResult({ row: 2, column: 1 })).toEqual({ row: 7, column: 1 });
    expect(places.toHeld(onHeader)).toEqual(onHeader);
    expect(places.toResult(onHeader)).toEqual(onHeader);
  });

  it("keeps a position inside the grid, down to the header alone when there are no rows", () => {
    expect(places.clamp({ row: 99, column: 99 })).toEqual({ row: 9, column: 2 });
    expect(places.clamp({ row: -9, column: -9 })).toEqual({ row: HEADER_ROW, column: 0 });
    expect(new GridPlaces(0, 0, 0).clamp({ row: 3, column: 3 })).toEqual({ row: HEADER_ROW, column: 0 });
  });

  it.each([
    ["ArrowUp", {}, { row: 3, column: 1 }],
    ["ArrowDown", {}, { row: 5, column: 1 }],
    ["ArrowLeft", {}, { row: 4, column: 0 }],
    ["ArrowRight", {}, { row: 4, column: 2 }],
    ["PageUp", {}, { row: 0, column: 1 }],
    ["PageDown", {}, { row: 11, column: 1 }],
    ["Home", {}, { row: 4, column: 0 }],
    ["End", {}, { row: 4, column: 2 }],
    ["Home", { ctrlKey: true }, { row: 0, column: 0 }],
    ["End", { metaKey: true }, { row: 9, column: 2 }],
  ])("%s %j moves from a cell", (key, modifiers, to) => {
    expect(places.commandFor(press(key, modifiers), onCell, 7)).toEqual({ kind: "move", to });
  });

  it("stays on the header on PageUp", () => {
    expect(places.commandFor(press("PageUp"), onHeader, 7)).toEqual({ kind: "move", to: onHeader });
  });

  it("passes only the rows of a page on PageUp, and moves from the header or with a modifier held", () => {
    expect(places.commandFor(press("PageUp"), onCell, 3)).toEqual({ kind: "move", to: { row: 1, column: 1 } });
    expect(places.commandFor(press("ArrowDown"), onHeader, 7)).toEqual({ kind: "move", to: { row: 0, column: 1 } });
    expect(places.commandFor(press("PageDown"), onHeader, 7)).toEqual({ kind: "move", to: { row: 6, column: 1 } });
    expect(places.commandFor(press("ArrowDown", { ctrlKey: true }), onCell, 7)).toEqual({
      kind: "move",
      to: { row: 5, column: 1 },
    });
  });

  it("resizes with Shift and a side arrow on the header only", () => {
    expect(places.commandFor(press("ArrowRight", { shiftKey: true }), onHeader, 7)).toEqual({
      kind: "resize",
      column: 1,
      direction: 1,
    });
    expect(places.commandFor(press("ArrowLeft", { shiftKey: true }), onHeader, 7)).toEqual({
      kind: "resize",
      column: 1,
      direction: -1,
    });
    expect(places.commandFor(press("ArrowLeft", { shiftKey: true }), onCell, 7)).toMatchObject({ kind: "move" });
  });

  it("copies and opens a cell, neither of which the header has", () => {
    expect(places.commandFor(press("C", { ctrlKey: true }), onCell, 7)).toEqual({ kind: "copy", at: onCell });
    expect(places.commandFor(press("Enter"), onCell, 7)).toEqual({ kind: "open", at: onCell });
    expect(places.commandFor(press("c", { metaKey: true }), onHeader, 7)).toBeUndefined();
    expect(places.commandFor(press("Enter"), onHeader, 7)).toBeUndefined();
  });

  it("leaves other keys alone", () => {
    expect(places.commandFor(press("a"), onCell, 7)).toBeUndefined();
    expect(places.commandFor(press("c"), onCell, 7)).toBeUndefined();
  });
});
