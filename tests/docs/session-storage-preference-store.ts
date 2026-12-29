import type { PreferenceStore } from "@massivedatascope/loom-front/ui";

/** A consumer's own `PreferenceStore`, over `sessionStorage`: the adapter the testing guide's example proves. */
export class SessionStoragePreferenceStore implements PreferenceStore {
  load(key: string): string | null {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  }

  save(key: string, value: string): void {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      // Blocked storage: the choice lasts for this page, as the port allows.
    }
  }
}
