import { describe, expect, it } from "vitest";
import type { PreferenceStore } from "../../ui/index.js";

/** Builds an empty store: a new one for each case. */
export type PreferenceStoreFactory = () => PreferenceStore;

/** What every `PreferenceStore` promises (its TSDoc), for the double and for each adapter alike. */
export function describePreferenceStoreContract(name: string, makeStore: PreferenceStoreFactory): void {
  describe(`${name} honours the PreferenceStore contract`, () => {
    it("loads null for a key never saved", () => {
      expect(makeStore().load("never-saved")).toBeNull();
    });

    it("loads what it saved, and the last value saved", () => {
      const store = makeStore();
      store.save("theme", "dark");
      expect(store.load("theme")).toBe("dark");
      store.save("theme", "light");
      expect(store.load("theme")).toBe("light");
    });

    it("keeps keys apart", () => {
      const store = makeStore();
      store.save("a", "1");
      store.save("b", "2");
      expect([store.load("a"), store.load("b")]).toEqual(["1", "2"]);
    });
  });
}
