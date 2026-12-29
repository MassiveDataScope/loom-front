import { describe, expect, it } from "vitest";
import { KeptSnapshot } from "../../../src/core/kept-snapshot.js";

describe("KeptSnapshot", () => {
  it("keeps the same object while every field says the same", () => {
    const first = { state: "open", count: 1 };
    const kept = new KeptSnapshot(first);

    expect(kept.replace({ state: "open", count: 1 })).toBe(false);
    expect(kept.value).toBe(first);
  });

  it("takes the next one when any field changes, and freezes it", () => {
    const kept = new KeptSnapshot({ state: "open", count: 1 });

    expect(kept.replace({ state: "open", count: 2 })).toBe(true);
    expect(kept.value).toEqual({ state: "open", count: 2 });
    expect(Object.isFrozen(kept.value)).toBe(true);
  });
});
