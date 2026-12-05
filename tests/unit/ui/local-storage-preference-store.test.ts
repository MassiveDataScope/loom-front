import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalStoragePreferenceStore } from "../../../src/ui/preference-store";

afterEach(() => vi.unstubAllGlobals());

function failing(): never {
  throw new DOMException("The operation is insecure.", "SecurityError");
}

describe("LocalStoragePreferenceStore", () => {
  it("reads back what it saved", () => {
    const entries = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => void entries.set(key, value),
    });
    const store = new LocalStoragePreferenceStore();
    expect(store.load("k")).toBeNull();
    store.save("k", "v");
    expect(store.load("k")).toBe("v");
  });

  it("never throws when storage is blocked: load gives null and save does nothing", () => {
    vi.stubGlobal("localStorage", { getItem: failing, setItem: failing });
    const store = new LocalStoragePreferenceStore();
    expect(store.load("k")).toBeNull();
    expect(() => store.save("k", "v")).not.toThrow();
  });

  it("never throws when there is no storage at all", () => {
    vi.stubGlobal("localStorage", undefined);
    const store = new LocalStoragePreferenceStore();
    expect(store.load("k")).toBeNull();
    expect(() => store.save("k", "v")).not.toThrow();
  });
});
