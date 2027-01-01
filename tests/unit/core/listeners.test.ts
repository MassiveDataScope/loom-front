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

    listeners.tell();

    expect(calls).toEqual(["first", "second"]);
  });

  it("stops calling a listener once it is removed, and removing it again does nothing", () => {
    const listeners = new Listeners();
    const listener = vi.fn();
    const remove = listeners.add(listener);

    remove();
    remove();
    listeners.tell();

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

    listeners.tell();

    expect(removed).toHaveBeenCalledTimes(1);
    expect(added).not.toHaveBeenCalled();
  });

  it("hands each listener what it is told", () => {
    const listeners = new Listeners<[string, number]>();
    const listener = vi.fn();
    listeners.add(listener);

    listeners.tell("rows", 2);

    expect(listener).toHaveBeenCalledExactlyOnceWith("rows", 2);
  });

  it("hands what a listener throws to the reporter it is given, and goes on", () => {
    const reported: unknown[] = [];
    const listeners = new Listeners((error) => reported.push(error));
    const broken = new Error("broken");
    const later = vi.fn();
    listeners.add(() => {
      throw broken;
    });
    listeners.add(later);

    listeners.tell();

    expect(reported).toEqual([broken]);
    expect(later).toHaveBeenCalledTimes(1);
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
    listeners.tell();

    expect(listener).not.toHaveBeenCalled();
  });
});
