export const THEMES = ["light", "dark"] as const;
export type ThemeName = (typeof THEMES)[number];
export type ThemedColour = Readonly<Record<ThemeName, string>>;

/** Every ground a mark or a text of the library can sit on. */
export const EVERY_SURFACE = [
  "--nt-color-canvas",
  "--nt-color-bg",
  "--nt-color-surface",
  "--nt-color-surface-raised",
  "--nt-color-surface-sunken",
  "--nt-color-surface-hover",
  "--nt-color-selection",
  "--nt-color-accent-surface",
] as const;

/** The colour tokens of a stylesheet, resolved per theme, with the contrast and hue the token tests measure. */
export class ThemeColours {
  constructor(private readonly css: string) {}

  /** These colours as they end up for a product whose own stylesheet, loaded after, is `css`. */
  overriddenBy(css: string): ThemeColours {
    // The first declaration found is the one read, so the last to load goes first.
    return new ThemeColours(`${css}\n${this.css}`);
  }

  /**
   * The `#rrggbb` a colour token takes in each theme, following `var(--nt-…)` to the token that holds the value.
   *
   * @throws Error when the token, or the one it points to, is not declared.
   */
  colour(name: string): ThemedColour {
    const value = new RegExp(`${name}:\\s*([^;]+);`).exec(this.css)?.[1] ?? "";
    const alias = /^var\((--nt-[\w-]+)\)$/.exec(value)?.[1];
    if (alias !== undefined) return this.colour(alias);
    const [, light, dark] = /^light-dark\(([^,]+),\s*([^)]+)\)$/.exec(value) ?? [];
    if (light === undefined || dark === undefined) throw new Error(`token ${name} not found`);
    return { light: light.trim(), dark: dark.trim() };
  }

  /** The WCAG contrast ratio between two tokens in one theme. */
  contrast(foreground: string, ground: string, theme: ThemeName): number {
    const luminances = [foreground, ground].map((name) => this.relativeLuminance(this.colour(name)[theme]));
    return (Math.max(...luminances) + 0.05) / (Math.min(...luminances) + 0.05);
  }

  /** The shortest distance between the hues of two tokens on the colour wheel, in degrees. */
  hueDistance(a: string, b: string, theme: ThemeName): number {
    const distance = Math.abs(this.hue(this.colour(a)[theme]) - this.hue(this.colour(b)[theme])) % 360;
    return Math.min(distance, 360 - distance);
  }

  private rgb(hex: string): readonly [number, number, number] {
    const digits = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    if (digits === null) throw new Error(`${hex} is not #rrggbb`);
    const [, r = "", g = "", b = ""] = digits;
    return [parseInt(r, 16), parseInt(g, 16), parseInt(b, 16)];
  }

  private channelLuminance(channel: number): number {
    const normalised = channel / 255;
    return normalised <= 0.04045 ? normalised / 12.92 : ((normalised + 0.055) / 1.055) ** 2.4;
  }

  private relativeLuminance(hex: string): number {
    const [r, g, b] = this.rgb(hex);
    return 0.2126 * this.channelLuminance(r) + 0.7152 * this.channelLuminance(g) + 0.0722 * this.channelLuminance(b);
  }

  /** In degrees; 0 for a grey, which has none. */
  private hue(hex: string): number {
    const [r, g, b] = this.rgb(hex);
    const max = Math.max(r, g, b);
    const delta = max - Math.min(r, g, b);
    if (delta === 0) return 0;
    if (max === r) return (((g - b) / delta + 6) % 6) * 60;
    if (max === g) return ((b - r) / delta + 2) * 60;
    return ((r - g) / delta + 4) * 60;
  }
}
