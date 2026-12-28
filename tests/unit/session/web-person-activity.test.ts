import { describe, expect, it, vi } from "vitest";
import { WebPersonActivity } from "../../../src/session";
import { FakeBrowserPage } from "../../support/fake-browser-page";

describe("WebPersonActivity", () => {
  function listening() {
    const page = new FakeBrowserPage();
    const activity = new WebPersonActivity(page);
    const acted = vi.fn();
    const returned = vi.fn();
    const stopActivity = activity.onActivity(acted);
    const stopReturn = activity.onReturn(returned);
    return { page, activity, acted, returned, stopActivity, stopReturn };
  }

  it.each(["keydown", "pointerdown", "pointermove", "wheel", "touchstart"])("counts %s as activity", (type) => {
    const { page, acted } = listening();
    page.emit("window", type);
    expect(acted).toHaveBeenCalledOnce();
  });

  it("counts nothing a script dispatched", () => {
    const { page, acted } = listening();
    page.emit("window", "keydown", false);
    page.emit("window", "pointerdown", false);
    expect(acted).not.toHaveBeenCalled();
  });

  it("does not listen to scrolling, which a page that follows its newest rows does by itself", () => {
    const { page } = listening();
    expect(page.listened.map(({ what }) => what)).not.toContain("window scroll");
  });

  it("listens passively and on the way down, so it delays no scroll and no handler hides the person", () => {
    const { page } = listening();
    for (const type of ["keydown", "pointerdown", "pointermove", "wheel", "touchstart"]) {
      expect(page.listened.find(({ what }) => what === `window ${type}`)?.options).toEqual({
        capture: true,
        passive: true,
      });
    }
  });

  it.each([
    ["window", "focus"],
    ["window", "pageshow"],
    ["document", "visibilitychange"],
  ] as const)("says the person is back on %s %s while the page is visible", (target, type) => {
    const { page, returned } = listening();
    page.emit(target, type);
    expect(returned).toHaveBeenCalledOnce();
    page.visibilityState = "hidden";
    page.emit(target, type);
    expect(returned).toHaveBeenCalledOnce();
  });

  it("leaves nothing listening once everybody has left", () => {
    const { page, stopActivity, stopReturn } = listening();
    stopActivity();
    stopReturn();
    expect(page.listened).toEqual([]);
  });

  it("uses the browser's own page unless given one, and touches it only when asked to listen", () => {
    expect(() => new WebPersonActivity()).not.toThrow();
  });
});
