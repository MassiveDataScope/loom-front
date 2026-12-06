import type { PreferenceStore } from "../ui/index.js";

/** In-memory `PreferenceStore`: what a test of a preference uses in place of the browser's storage. */
export class MemoryPreferenceStore implements PreferenceStore {
  readonly entries = new Map<string, string>();

  load(key: string): string | null {
    return this.entries.get(key) ?? null;
  }

  save(key: string, value: string): void {
    this.entries.set(key, value);
  }
}
