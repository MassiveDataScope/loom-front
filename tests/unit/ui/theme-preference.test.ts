import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalStoragePreferenceStore } from "../../../src/ui/preference-store";
import { THEMES, ThemePreference } from "../../../src/ui/theme-preference";
import { MemoryPreferenceStore } from "../../../src/testing";
import { MemoryStorage } from "../../support/preference-doubles";

let store: MemoryPreferenceStore;

beforeEach(() => {
  store = new MemoryPreferenceStore();
  vi.stubGlobal("localStorage", new MemoryStorage());
});

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
  vi.unstubAllGlobals();
});

describe("ThemePreference", () => {
  it("offers light, dark and system", () => {
    expect(THEMES).toEqual(["light", "dark", "system"]);
  });

  it("defaults to the system preference when nothing valid is stored", () => {
    const preference = new ThemePreference(store);
    expect(preference.load()).toBe("system");
    store.save("loom.theme", "neon");
    expect(preference.load()).toBe("system");
    store.save("loom.theme", "dark");
    expect(preference.load()).toBe("dark");
  });

  it("applies and remembers an explicit choice, and lets system remove it", () => {
    const preference = new ThemePreference(store);
    preference.apply("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(preference.load()).toBe("dark");

    preference.apply("system");
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    expect(preference.load()).toBe("system");
  });

  it("applies to the root it is given", () => {
    const root = document.createElement("section");
    new ThemePreference(store).apply("light", root);
    expect(root.getAttribute("data-theme")).toBe("light");
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
  });

  it("stores under the key it is given, so a product keeps its users' choice", () => {
    new ThemePreference(store, "periplo.theme").apply("light");
    expect(store.entries.get("periplo.theme")).toBe("light");
    expect(store.entries.has("loom.theme")).toBe(false);
  });

  it("keeps working when storage is unavailable", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", Object.assign(new MemoryStorage(), { getItem: blocked, setItem: blocked }));
    const preference = new ThemePreference(new LocalStoragePreferenceStore());
    expect(preference.load()).toBe("system");
    expect(() => preference.apply("light")).not.toThrow();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
});

describe("ThemePreference.bootstrapSnippet", () => {
  const run = (snippet: string | null) => new Function(snippet ?? "throw new Error('no snippet')")();
  const local = () => new LocalStoragePreferenceStore();

  it("applies the stored theme before first paint", () => {
    const snippet = new ThemePreference(local()).bootstrapSnippet();
    localStorage.setItem("loom.theme", "dark");
    run(snippet);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");

    document.documentElement.removeAttribute("data-theme");
    localStorage.setItem("loom.theme", "system");
    run(snippet);
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
  });

  it("reads the configured key", () => {
    localStorage.setItem("periplo.theme", "light");
    run(new ThemePreference(local(), "periplo.theme").bootstrapSnippet());
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("is constant for a given key, so a CSP hash can allow it", () => {
    expect(new ThemePreference(local(), "a").bootstrapSnippet()).toBe(
      new ThemePreference(local(), "a").bootstrapSnippet(),
    );
    expect(new ThemePreference(local(), "a").bootstrapSnippet()).not.toBe(
      new ThemePreference(local(), "b").bootstrapSnippet(),
    );
  });

  it("escapes a hostile key: it can neither close the script nor inject code", () => {
    const key = `x"</script><script>alert(1)</script><!--\u2028'`;
    const snippet = new ThemePreference(local(), key).bootstrapSnippet() ?? "";
    expect(snippet.toLowerCase()).not.toContain("</script");
    expect(snippet).not.toContain("<!--");
    expect(snippet).not.toContain("\u2028");

    localStorage.setItem(key, "dark");
    run(snippet);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("gives no snippet for a store an inline script cannot read", () => {
    expect(new ThemePreference(store).bootstrapSnippet()).toBeNull();
  });
});
