import { describe, expect, it } from "vitest";
import { LinkedAbort } from "../../../src/core/linked-abort.js";
import { Garbage } from "../../support/garbage.js";

describe("LinkedAbort", () => {
  it("aborts with the reason of whichever source aborts first", () => {
    const [first, second] = [new AbortController(), new AbortController()];
    const { signal } = new LinkedAbort([first.signal, second.signal]);
    second.abort("second");
    first.abort("first");
    expect(signal.reason).toBe("second");
  });

  it("is born aborted when a source already was", () => {
    expect(new LinkedAbort([new AbortController().signal, AbortSignal.abort("before")]).signal.reason).toBe("before");
  });

  it("no longer follows its sources once released", () => {
    const source = new AbortController();
    const link = new LinkedAbort([source.signal]);
    link.release();
    source.abort();
    expect(link.signal.aborted).toBe(false);
  });

  it("still aborts after a collection, though only its listener is left", async () => {
    const source = new AbortController();
    let reason: unknown;
    (() => {
      new LinkedAbort([source.signal]).signal.addEventListener("abort", (event) => {
        reason = (event.target as AbortSignal).reason;
      });
    })();
    await Garbage.collect();
    source.abort("late");
    expect(reason).toBe("late");
  });
});
