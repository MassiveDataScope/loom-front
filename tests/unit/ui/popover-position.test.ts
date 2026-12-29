import { describe, expect, it } from "vitest";
import { popoverPositionOf } from "../../../src/ui/popover-position";

const WINDOW = { width: 800, height: 600 };
const PANEL = { width: 200, height: 100 };

const buttonAt = (left: number, top: number) => ({ left, right: left + 80, top, bottom: top + 30 });

describe("where a panel goes", () => {
  it("goes below its button, aligned with its start", () => {
    expect(popoverPositionOf(buttonAt(100, 50), PANEL, WINDOW)).toEqual({ left: 100, top: 84, maxHeight: 508 });
  });

  it("goes above when there is no room below", () => {
    expect(popoverPositionOf(buttonAt(100, 540), PANEL, WINDOW)).toEqual({ left: 100, top: 436, maxHeight: 528 });
  });

  it("never leaves the window on either side", () => {
    expect(popoverPositionOf(buttonAt(750, 50), PANEL, WINDOW).left).toBe(592);
    expect(popoverPositionOf(buttonAt(-40, 50), PANEL, WINDOW).left).toBe(8);
  });

  it("takes the roomier side and scrolls when it fits neither", () => {
    const tall = { width: 200, height: 900 };
    expect(popoverPositionOf(buttonAt(100, 100), tall, WINDOW)).toEqual({ left: 100, top: 134, maxHeight: 458 });
    expect(popoverPositionOf(buttonAt(100, 450), tall, WINDOW)).toEqual({ left: 100, top: 8, maxHeight: 438 });
  });

  it("stays in the window when its button has been scrolled out of it", () => {
    expect(popoverPositionOf(buttonAt(100, -300), PANEL, WINDOW).top).toBe(8);
    expect(popoverPositionOf(buttonAt(100, 900), PANEL, WINDOW).top).toBe(492);
  });

  it("lines up with its button's right edge when the text runs right to left, still inside the window", () => {
    expect(popoverPositionOf(buttonAt(400, 50), PANEL, WINDOW, true).left).toBe(280);
    expect(popoverPositionOf(buttonAt(20, 50), PANEL, WINDOW, true).left).toBe(8);
    expect(popoverPositionOf(buttonAt(780, 50), PANEL, WINDOW, true).left).toBe(592);
  });
});
