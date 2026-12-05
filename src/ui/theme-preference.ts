import type { PreferenceStore } from "./preference-store.js";

export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

export const DEFAULT_THEME_STORAGE_KEY = "loom.theme";

/** Characters that could end an inline script or a JS string early once a key is inlined in HTML. */
const SCRIPT_UNSAFE = /[<>\u2028\u2029]/g;

/** The user's light, dark or system choice: kept in a `PreferenceStore`, shown through `data-theme`. */
export class ThemePreference {
  constructor(
    private readonly store: PreferenceStore,
    private readonly storageKey: string = DEFAULT_THEME_STORAGE_KEY,
  ) {}

  /** The stored choice, or `system` when there is none or it is not a theme. */
  load(): Theme {
    const stored = this.store.load(this.storageKey);
    return this.isTheme(stored) ? stored : "system";
  }

  /** Applies a theme to `root` and remembers it; `system` defers to the OS preference. */
  apply(theme: Theme, root: HTMLElement = document.documentElement): void {
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
    this.store.save(this.storageKey, theme);
  }

  /**
   * Code for an inline `<script>` in `<head>`, before any stylesheet paints, so an explicit choice never flashes
   * the other theme. It reads `localStorage` itself, so it matches `LocalStoragePreferenceStore` only.
   * Constant for a given key: under a strict CSP, allow it by its hash rather than with `unsafe-inline`.
   */
  bootstrapSnippet(): string {
    const key = JSON.stringify(this.storageKey).replace(
      SCRIPT_UNSAFE,
      (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
    return `try{var t=localStorage.getItem(${key});if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t);}catch(e){}`;
  }

  private isTheme(value: string | null): value is Theme {
    return (THEMES as readonly (string | null)[]).includes(value);
  }
}
