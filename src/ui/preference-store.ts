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

/** A store an inline `<script>` can read before the application loads, to apply a preference before first paint. */
export interface InlineReadablePreferenceStore extends PreferenceStore {
  /** A JavaScript expression that evaluates to what `load(key)` returns, safe to inline in HTML. */
  inlineReadExpression(key: string): string;
}

/** Characters that could end an inline script or a JS string early once a key is inlined in HTML. */
const SCRIPT_UNSAFE = /[<>\u2028\u2029]/g;

/** `PreferenceStore` over the browser's `localStorage`. The only module allowed to touch browser storage. */
export class LocalStoragePreferenceStore implements InlineReadablePreferenceStore {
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

  /** `localStorage.getItem(key)`, with the key escaped so it can neither end the script nor the string. */
  inlineReadExpression(key: string): string {
    const literal = JSON.stringify(key).replace(
      SCRIPT_UNSAFE,
      (character) => String.raw`\u${(character.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}`,
    );
    return `localStorage.getItem(${literal})`;
  }
}
