/**
 * Where a user's interface preferences (a theme, never a credential) persist between visits.
 *
 * - `load` returns `null` when nothing is stored or storage is unavailable; it never throws.
 * - `save` never throws: when storage is blocked the choice lasts only for the page.
 */
export interface PreferenceStore {
  load(key: string): string | null;
  save(key: string, value: string): void;
}

/** `PreferenceStore` over the browser's `localStorage`. The only module allowed to touch browser storage. */
export class LocalStoragePreferenceStore implements PreferenceStore {
  load(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  save(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Private mode, blocked storage or no storage at all: the choice simply lasts for this page.
    }
  }
}
