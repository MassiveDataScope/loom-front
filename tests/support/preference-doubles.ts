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
export class MemoryStorage implements Storage {
  [name: string]: unknown;
  private readonly entries = new Map<string, string>();

  get length(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
  }

  getItem(key: string): string | null {
    return this.entries.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.entries.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.entries.delete(key);
  }

  setItem(key: string, value: string): void {
    this.entries.set(key, String(value));
  }
}
