import type { PreferenceStore } from "../../src/ui";

/** In-memory `PreferenceStore`: the double every test of a preference uses. */
export class MemoryPreferenceStore implements PreferenceStore {
  readonly entries = new Map<string, string>();

  load(key: string): string | null {
    return this.entries.get(key) ?? null;
  }

  save(key: string, value: string): void {
    this.entries.set(key, value);
  }
}

/** A `Storage` in memory: Node >= 25 defines its own `localStorage`, which hides jsdom's. */
export function memoryStorage(): Storage {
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
