import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalStoragePreferenceStore, type PreferenceStore } from "../../../src/ui/preference-store";
import { THEMES, ThemePreference } from "../../../src/ui/theme-preference";

class MemoryPreferenceStore implements PreferenceStore {
  readonly entries = new Map<string, string>();

  load(key: string): string | null {
    return this.entries.get(key) ?? null;
  }

  save(key: string, value: string): void {
    this.entries.set(key, value);
  }
}

/** Node >= 25 defines its own `localStorage`, which hides jsdom's: a memory stub keeps the snippet tests stable. */
function memoryStorage(): Storage {
  const entries = new Map<string, string>();
  return {
    get length() {
      return entries.size;
    },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => void entries.delete(key),
    setItem: (key, value) => void entries.set(key, String(value)),
  };
}

let store: MemoryPreferenceStore;

beforeEach(() => {
  store = new MemoryPreferenceStore();
  vi.stubGlobal("localStorage", memoryStorage());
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
    vi.stubGlobal("localStorage", { ...memoryStorage(), getItem: blocked, setItem: blocked });
    const preference = new ThemePreference(new LocalStoragePreferenceStore());
    expect(preference.load()).toBe("system");
    expect(() => preference.apply("light")).not.toThrow();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
});

describe("ThemePreference.bootstrapSnippet", () => {
  const run = (snippet: string) => new Function(snippet)();

  it("applies the stored theme before first paint", () => {
    const snippet = new ThemePreference(store).bootstrapSnippet();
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
    run(new ThemePreference(store, "periplo.theme").bootstrapSnippet());
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("is constant for a given key, so a CSP hash can allow it", () => {
    expect(new ThemePreference(store, "a").bootstrapSnippet()).toBe(new ThemePreference(store, "a").bootstrapSnippet());
    expect(new ThemePreference(store, "a").bootstrapSnippet()).not.toBe(new ThemePreference(store, "b").bootstrapSnippet());
  });

  it("escapes a hostile key: it can neither close the script nor inject code", () => {
    const key = `x"</script><script>alert(1)</script><!--\u2028'`;
    const snippet = new ThemePreference(store, key).bootstrapSnippet();
    expect(snippet.toLowerCase()).not.toContain("</script");
    expect(snippet).not.toContain("<!--");
    expect(snippet).not.toContain("\u2028");

    localStorage.setItem(key, "dark");
    run(snippet);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("keeps the playground inline script identical to the snippet of its key", () => {
    const html = readFileSync(join(import.meta.dirname, "..", "..", "..", "playground", "index.html"), "utf8");
    expect(html).toContain(new ThemePreference(store).bootstrapSnippet());
  });
});
