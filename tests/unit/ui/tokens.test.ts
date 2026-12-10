import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SourceTree } from "../../support/source-tree";

const SRC = join(import.meta.dirname, "..", "..", "..", "src");

describe("design tokens", () => {
  const tokens = readFileSync(join(SRC, "ui", "tokens.css"), "utf8");

  it("defines every token group for both themes and honours reduced motion", () => {
    for (const group of ["color", "space", "font", "radius", "shadow", "motion"]) {
      expect(tokens, group).toMatch(new RegExp(`--nt-${group}-`));
    }
    expect(tokens).toContain("color-scheme: light dark");
    expect(tokens).toMatch(/\[data-theme="dark"\]\s*\{\s*color-scheme: dark;/);
    expect(tokens).toMatch(/\[data-theme="light"\]\s*\{\s*color-scheme: light;/);
    expect(tokens).toContain("prefers-reduced-motion: reduce");
  });

  it("declares every colour once, for both themes", () => {
    const colours = [...tokens.matchAll(/(--nt-color-[a-z-]+)\s*:\s*([^;]+);/g)];
    expect(colours.length).toBeGreaterThan(8);
    expect(new Set(colours.map((match) => match[1])).size).toBe(colours.length);
    expect(colours.filter((match) => !match[2]?.startsWith("light-dark("))).toEqual([]);
  });

  const lightDark = (name: string): { light: string; dark: string } => {
    const match = tokens.match(new RegExp(`${name}:\\s*light-dark\\(([^,]+),\\s*([^)]+)\\)`));
    const [, light, dark] = match ?? [];
    if (light === undefined || dark === undefined) throw new Error(`token ${name} not found`);
    return { light: light.trim(), dark: dark.trim() };
  };

  const toRgb = (hex: string): readonly [number, number, number] => {
    const value = hex.replace("#", "");
    return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
  };

  const channelLuminance = (channel: number): number => {
    const normalised = channel / 255;
    return normalised <= 0.04045 ? normalised / 12.92 : ((normalised + 0.055) / 1.055) ** 2.4;
  };

  const relativeLuminance = (hex: string): number => {
    const [r, g, b] = toRgb(hex);
    return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
  };

  const contrastRatio = (a: string, b: string): number => {
    const [la, lb] = [relativeLuminance(a), relativeLuminance(b)];
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };

  const themes = ["light", "dark"] as const;

  /** Every pair of `foreground` on each of `grounds`, in both themes, at `minimum`:1 or more. */
  const expectContrast = (foreground: string, grounds: readonly string[], minimum: number): void => {
    const colour = lightDark(foreground);
    for (const groundName of grounds) {
      const ground = lightDark(groundName);
      for (const theme of themes) {
        expect(
          contrastRatio(colour[theme], ground[theme]),
          `${foreground} on ${groundName}, ${theme}`,
        ).toBeGreaterThanOrEqual(minimum);
      }
    }
  };

  /** The hue of a #rrggbb colour, in degrees (0 for a grey, which has none). */
  const hueOf = (hex: string): number => {
    const [r, g, b] = toRgb(hex).map((channel) => channel / 255);
    if (r === undefined || g === undefined || b === undefined) throw new Error(`${hex} is not #rrggbb`);
    const max = Math.max(r, g, b);
    const delta = max - Math.min(r, g, b);
    if (delta === 0) return 0;
    const sector = max === r ? ((g - b) / delta + 6) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
    return sector * 60;
  };

  const TYPE_FAMILIES = ["integer", "decimal", "text", "temporal", "boolean", "nested"];

  /** The shortest distance between two hues on the colour wheel. */
  const hueDistance = (a: string, b: string): number => {
    const distance = Math.abs(hueOf(a) - hueOf(b)) % 360;
    return Math.min(distance, 360 - distance);
  };

  const ACCENT_GROUNDS = [
    "--nt-color-bg",
    "--nt-color-surface",
    "--nt-color-surface-raised",
    "--nt-color-surface-sunken",
    "--nt-color-surface-hover",
    "--nt-color-selection",
    "--nt-color-accent-surface",
  ];

  it("keeps the accent readable as text (>= 4.5:1) on every surface it can sit on, so links need no second token", () => {
    expectContrast("--nt-color-accent", ACCENT_GROUNDS, 4.5);
  });

  it("keeps a label on the accent fill readable (>= 4.5:1)", () => {
    expectContrast("--nt-color-on-accent", ["--nt-color-accent", "--nt-color-accent-hover"], 4.5);
  });

  it("keeps the focus ring visible (>= 3:1) on every surface", () => {
    expectContrast("--nt-color-focus", ACCENT_GROUNDS, 3);
  });

  it("keeps danger readable as text (>= 4.5:1) on the page, the chrome and its own surface, and its label on its fill", () => {
    expectContrast("--nt-color-danger", ["--nt-color-bg", "--nt-color-surface", "--nt-color-danger-surface"], 4.5);
    expectContrast("--nt-color-on-danger", ["--nt-color-danger", "--nt-color-danger-hover"], 4.5);
  });

  it.each(["--nt-color-danger"])(
    "keeps %s at least 30 degrees of hue away from the accent, so an error never reads as a link",
    (name) => {
      const accent = lightDark("--nt-color-accent");
      const colour = lightDark(name);
      for (const theme of themes)
        expect(hueDistance(colour[theme], accent[theme]), `${name}, ${theme}`).toBeGreaterThanOrEqual(30);
    },
  );

  it.each(["--nt-color-accent", "--nt-color-danger"])(
    "keeps every data-type family at least 25 degrees of hue away from %s, so a type never reads as an action or a failure",
    (name) => {
      const other = lightDark(name);
      for (const family of TYPE_FAMILIES) {
        const colour = lightDark(`--nt-color-type-${family}`);
        for (const theme of themes)
          expect(hueDistance(colour[theme], other[theme]), `${family}, ${theme}`).toBeGreaterThanOrEqual(25);
      }
    },
  );

  it("styles a bare link in the accent", () => {
    expect(tokens).toMatch(/:where\(a\)\s*\{[^}]*color:\s*var\(--nt-color-accent\)/);
  });

  it("keeps the strong border visible (>= 3:1) on bg, surface and surface-sunken", () => {
    expectContrast("--nt-color-border-strong", ["--nt-color-bg", "--nt-color-surface", "--nt-color-surface-sunken"], 3);
  });

  it.each(TYPE_FAMILIES)(
    "keeps the %s type glyph readable (>= 4.5:1) on its badge surface and on the page background",
    (family) => {
      expectContrast(`--nt-color-type-${family}`, [`--nt-color-type-${family}-surface`, "--nt-color-bg"], 4.5);
    },
  );

  it("ships no web font: both families are system stacks a product may prepend its own face to", () => {
    const families = [...tokens.matchAll(/--nt-font-family(?:-mono)?:\s*([^;]+);/g)].map((match) => match[1] ?? "");
    expect(families).toHaveLength(2);
    for (const family of families) expect(family, family).toMatch(/^ui-(sans-serif|monospace),/);
    expect(tokens).not.toMatch(/@import|@font-face|url\(/);
  });

  it("has no type size below 11px", () => {
    const sizes = [...tokens.matchAll(/--nt-font-size-[a-z0-9-]+:\s*([\d.]+)(rem|px)/g)].map(
      (match) => Number(match[1]) * (match[2] === "rem" ? 16 : 1),
    );
    expect(sizes.length).toBeGreaterThan(4);
    expect(sizes.filter((size) => size < 11)).toEqual([]);
  });

  it("asks for tabular figures only, a feature every system face has", () => {
    expect(tokens).toMatch(/--nt-font-features-data:\s*"tnum";/);
  });

  it("keeps component styles free of loose colours and pixel values", () => {
    const files = new SourceTree(SRC).files((name) => name.endsWith(".module.css"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      expect(css.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\b\d*\.?\d+px\b/g) ?? [], file).toEqual([]);
    }
  });
});

describe("neutral tokens", () => {
  const tokens = readFileSync(join(SRC, "ui", "tokens.css"), "utf8");

  /** The chrome: every colour between the Surfaces heading and the Accent heading of tokens.css. */
  const chrome = tokens.slice(tokens.indexOf("── Surfaces"), tokens.indexOf("── Accent"));
  /** Tinted on purpose: a selected row and the soft accent fill must read as selection and accent. */
  const TINTED = new Set(["selection", "accent-surface"]);
  const chromeGreys = [
    ...chrome.matchAll(/--nt-color-([a-z-]+):\s*light-dark\(#([0-9a-f]{6}),\s*#([0-9a-f]{6})\)/g),
  ].filter((match) => !TINTED.has(match[1] ?? ""));

  it("finds every chrome colour of the surfaces, text and border sections", () => {
    expect(chromeGreys.map((match) => match[1])).toEqual(
      expect.arrayContaining(["bg", "surface", "text", "text-subtle", "null", "border-subtle"]),
    );
  });

  it.each(chromeGreys.map((match) => [match[1], match[2], match[3]]))(
    "draws --nt-color-%s in pure grey: the chrome carries no product's tint",
    (name, light, dark) => {
      for (const hex of [light ?? "", dark ?? ""]) {
        expect(new Set([hex.slice(0, 2), hex.slice(2, 4), hex.slice(4, 6)]).size, `${name} #${hex}`).toBe(1);
      }
    },
  );

  it("names no product", () => {
    expect(tokens).not.toMatch(/periplo|massivedatascope|geist/i);
  });
});

describe("the three token tiers (FR-021)", () => {
  const css = readFileSync(join(SRC, "ui", "tokens.css"), "utf8");
  const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
  const tierOrder = [...root.matchAll(/Tier: (primitive|semantic|component)/g)].map((match) => match[1]);

  it("sorts the root tokens into primitive, semantic and component sections, in that order", () => {
    expect(tierOrder).toEqual(["primitive", "semantic", "component"]);
  });

  it("keeps a component token only while one of the library's own components uses it", () => {
    const component = root.slice(root.indexOf("Tier: component"));
    const names = [...component.matchAll(/(--nt-[\w-]+)\s*:/g)].map((match) => match[1] ?? "");
    const sources = new SourceTree(SRC)
      .files((name) => /\.(css|tsx?)$/.test(name) && name !== "tokens.css")
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => !sources.includes(`var(${name}`))).toEqual([]);
  });
});
