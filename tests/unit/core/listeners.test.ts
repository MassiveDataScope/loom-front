import { describe, expect, it, vi } from "vitest";
import { Listeners } from "../../../src/core/listeners.js";

describe("Listeners", () => {
  it("calls every listener in the order they were added, one added twice only once", () => {
    const listeners = new Listeners();
    const calls: string[] = [];
    const first = () => calls.push("first");
    listeners.add(first);
    listeners.add(() => calls.push("second"));
    listeners.add(first);

    listeners.notify();

    expect(calls).toEqual(["first", "second"]);
  });

  it("stops calling a listener once it is removed, and removing it again does nothing", () => {
    const listeners = new Listeners();
    const listener = vi.fn();
    const remove = listeners.add(listener);

    remove();
    remove();
    listeners.notify();

    expect(listener).not.toHaveBeenCalled();
  });

  it("tells those there were when it began, whatever a listener adds or removes meanwhile", () => {
    const listeners = new Listeners();
    const added = vi.fn();
    const removed = vi.fn();
    let remove = () => {};
    listeners.add(() => {
      remove();
      listeners.add(added);
    });
    remove = listeners.add(removed);

    listeners.notify();

    expect(removed).toHaveBeenCalledTimes(1);
    expect(added).not.toHaveBeenCalled();
  });

  it("lets a listener's error through, leaving the later ones untold", () => {
    const listeners = new Listeners();
    const later = vi.fn();
    listeners.add(() => {
      throw new Error("broken");
    });
    listeners.add(later);

    expect(() => listeners.notify()).toThrow("broken");
    expect(later).not.toHaveBeenCalled();
  });

  it("hands each listener to the delivery it is given", () => {
    const listeners = new Listeners();
    const listener = vi.fn();
    const delivered: unknown[] = [];
    listeners.add(listener);

    listeners.notify((each) => delivered.push(each));

    expect(delivered).toEqual([listener]);
    expect(listener).not.toHaveBeenCalled();
  });

  it("writes a failure it is told of in the console where the platform cannot report it, as in Node", () => {
    vi.stubGlobal("reportError", undefined);
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const listeners = new Listeners();
    const broken = new Error("broken");
    const later = vi.fn();
    listeners.add(() => {
      throw broken;
    });
    listeners.add(later);

    listeners.tell();

    expect(written).toHaveBeenCalledExactlyOnceWith(broken);
    expect(later).toHaveBeenCalledTimes(1);
    written.mockRestore();
    vi.unstubAllGlobals();
  });

  it("forgets everyone on clear", () => {
    const listeners = new Listeners();
    const listener = vi.fn();
    listeners.add(listener);

    listeners.clear();
    listeners.notify();

    expect(listener).not.toHaveBeenCalled();
  });
});
