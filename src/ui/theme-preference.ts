import type { InlineReadablePreferenceStore, PreferenceStore } from "./preference-store.js";

export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

export const DEFAULT_THEME_STORAGE_KEY = "loom.theme";

const THEME_ATTRIBUTE = "data-theme";
/** The themes pinned on the document; `system` is the absence of the attribute. */
const PINNED_THEMES = THEMES.filter((theme) => theme !== "system");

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
    if (theme === "system") root.removeAttribute(THEME_ATTRIBUTE);
    else root.setAttribute(THEME_ATTRIBUTE, theme);
    this.store.save(this.storageKey, theme);
  }

  /**
   * Code for an inline `<script>` in `<head>`, before any stylesheet paints, so an explicit choice never flashes
   * the other theme; `null` when the store cannot be read from an inline script. Constant for a given key:
   * under a strict CSP, allow it by its hash rather than with `unsafe-inline`.
   */
  bootstrapSnippet(): string | null {
    if (!this.isInlineReadable(this.store)) return null;
    const read = this.store.inlineReadExpression(this.storageKey);
    const pinned = PINNED_THEMES.map((theme) => `t===${JSON.stringify(theme)}`).join("||");
    return `try{var t=${read};if(${pinned})document.documentElement.setAttribute("${THEME_ATTRIBUTE}",t);}catch(e){}`;
  }

  private isTheme(value: string | null): value is Theme {
    return (THEMES as readonly (string | null)[]).includes(value);
  }

  private isInlineReadable(store: PreferenceStore): store is InlineReadablePreferenceStore {
    return typeof (store as Partial<InlineReadablePreferenceStore>).inlineReadExpression === "function";
  }
}
