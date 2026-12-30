import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SourceTree } from "../../support/source-tree";
import { EVERY_SURFACE, ThemeColours, THEMES } from "../../support/theme-colours";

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
    const declared = [...tokens.matchAll(/(--nt-color-[a-z-]+)\s*:\s*([^;]+);/g)];
    expect(declared.length).toBeGreaterThan(8);
    expect(new Set(declared.map((match) => match[1])).size).toBe(declared.length);
    const single = declared.filter((match) => !match[2]?.startsWith("light-dark("));
    expect(single.map((match) => [match[1], match[2]])).toEqual([["--nt-color-focus", "var(--nt-color-brand)"]]);
  });

  const colours = new ThemeColours(tokens);

  /** Every pair of `foreground` on each of `grounds`, in both themes, at `minimum`:1 or more. */
  const expectContrast = (foreground: string, grounds: readonly string[], minimum: number): void => {
    for (const ground of grounds) {
      for (const theme of THEMES) {
        expect(
          colours.contrast(foreground, ground, theme),
          `${foreground} on ${ground}, ${theme}`,
        ).toBeGreaterThanOrEqual(minimum);
      }
    }
  };

  it.each(["--nt-color-bg", "--nt-color-surface-raised"])(
    "keeps a hovered control apart from %s (>= 1.1:1), or a menu item shows nothing under the pointer",
    (ground) => {
      expectContrast("--nt-color-surface-hover", [ground], 1.1);
      expectContrast("--nt-color-accent-surface", [ground], 1.1);
    },
  );

  it("tells a sunken ground from a hovered one, so a group row is not a row under the pointer", () => {
    const [sunken, hover] = [colours.colour("--nt-color-surface-sunken"), colours.colour("--nt-color-surface-hover")];
    for (const theme of THEMES) expect(sunken[theme], theme).not.toBe(hover[theme]);
  });

  it("keeps what a pressed, checked or wrong control shows readable and visible", () => {
    expectContrast("--nt-color-text", ["--nt-color-accent-surface", "--nt-color-row-checked"], 4.5);
    expectContrast("--nt-color-accent", ["--nt-color-bg", "--nt-color-surface", "--nt-color-surface-raised"], 3);
    expectContrast("--nt-color-border-strong", ["--nt-color-row-checked"], 3);
    expectContrast("--nt-color-danger", ["--nt-color-danger-surface"], 3);
  });

  it.each(THEMES)("dims the page behind a dialog, never lights it up (%s)", (theme) => {
    const dialog = readFileSync(join(SRC, "ui", "Dialog.module.css"), "utf8");
    expect(dialog).toMatch(/::backdrop\s*\{\s*background: color-mix\(in srgb, var\(--nt-color-scrim\) /);
    const lightness = parseInt(colours.colour("--nt-color-scrim")[theme].slice(1, 3), 16);
    expect(lightness).toBeLessThan(parseInt(colours.colour("--nt-color-canvas")[theme].slice(1, 3), 16));
  });

  const TYPE_FAMILIES = ["integer", "decimal", "text", "temporal", "boolean", "nested"];

  it("keeps the accent readable as text (>= 4.5:1) on every surface it can sit on, so links need no second token", () => {
    expectContrast("--nt-color-accent", EVERY_SURFACE, 4.5);
  });

  it("keeps a label on the accent fill readable (>= 4.5:1)", () => {
    expectContrast("--nt-color-on-accent", ["--nt-color-accent", "--nt-color-accent-hover"], 4.5);
  });

  it.each(["--nt-color-brand", "--nt-color-focus"])("keeps %s visible (>= 3:1) on every surface", (name) => {
    expectContrast(name, EVERY_SURFACE, 3);
  });

  it.each(["--nt-color-info", "--nt-color-success", "--nt-color-warning"])(
    "keeps %s readable as text (>= 4.5:1) on every surface and on its own",
    (name) => {
      expectContrast(name, [...EVERY_SURFACE, `${name}-surface`], 4.5);
    },
  );

  it("keeps what a checked row says readable (>= 4.5:1)", () => {
    for (const foreground of ["--nt-color-text", "--nt-color-text-subtle", "--nt-color-accent"]) {
      expectContrast(foreground, ["--nt-color-row-checked"], 4.5);
    }
  });

  it("keeps the idle sort arrow readable (>= 4.5:1) on the header", () => {
    expectContrast("--nt-color-text-subtle", ["--nt-color-surface"], 4.5);
  });

  it("tells the page from what lies on it, in both themes", () => {
    const [canvas, bg] = [colours.colour("--nt-color-canvas"), colours.colour("--nt-color-bg")];
    for (const theme of THEMES) expect(canvas[theme], theme).not.toBe(bg[theme]);
    expect(tokens).toMatch(/\nbody\s*\{[^}]*background:\s*var\(--nt-color-canvas\)/);
  });

  it("keeps danger readable as text (>= 4.5:1) on every surface and on its own, and its label on its fill", () => {
    expectContrast("--nt-color-danger", [...EVERY_SURFACE, "--nt-color-danger-surface"], 4.5);
    expectContrast("--nt-color-on-danger", ["--nt-color-danger", "--nt-color-danger-hover"], 4.5);
  });

  it.each(["--nt-color-danger"])(
    "keeps %s at least 30 degrees of hue away from the brand, so an error never reads as a mark of where you are",
    (name) => {
      for (const theme of THEMES)
        expect(colours.hueDistance(name, "--nt-color-brand", theme), `${name}, ${theme}`).toBeGreaterThanOrEqual(30);
    },
  );

  it.each(["--nt-color-brand", "--nt-color-danger"])(
    "keeps every data-type family at least 25 degrees of hue away from %s, so a type never reads as the brand or a failure",
    (name) => {
      for (const family of TYPE_FAMILIES) {
        for (const theme of THEMES)
          expect(
            colours.hueDistance(`--nt-color-type-${family}`, name, theme),
            `${family}, ${theme}`,
          ).toBeGreaterThanOrEqual(25);
      }
    },
  );

  it("styles a bare link in the accent, always underlined: ink alone does not tell it from the text", () => {
    expect(tokens).toMatch(/:where\(a\)\s*\{[^}]*color:\s*var\(--nt-color-accent\)/);
    expect(tokens).toMatch(/:where\(a\)\s*\{[^}]*text-decoration-line:\s*underline/);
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

  it("sets titles in the interface face unless a product gives them their own", () => {
    expect(tokens).toMatch(/--nt-font-family-heading:\s*var\(--nt-font-family\);/);
  });

  it("sizes text at 12, 13, 14 and 16 px", () => {
    const sizes = ["xs", "sm", "md", "lg"].map((step) =>
      Number(new RegExp(`--nt-font-size-${step}:\\s*([\\d.]+)rem;`).exec(tokens)?.[1]),
    );
    expect(sizes.map((rem) => rem * 16)).toEqual([12, 13, 14, 16]);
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
  /** Tinted on purpose: a selection must read as one. */
  const TINTED = new Set(["selection"]);
  const chromeGreys = [
    ...chrome.matchAll(/--nt-color-([a-z-]+):\s*light-dark\(#([0-9a-f]{6}),\s*#([0-9a-f]{6})\)/g),
  ].filter((match) => !TINTED.has(match[1] ?? ""));

  it("finds every chrome colour of the surfaces, text and border sections", () => {
    expect(chromeGreys.map((match) => match[1])).toEqual(
      expect.arrayContaining([
        "canvas",
        "bg",
        "surface",
        "accent-surface",
        "text",
        "text-subtle",
        "null",
        "border-subtle",
      ]),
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

describe("the token names, which are the contract with every product", () => {
  const css = readFileSync(join(SRC, "ui", "tokens.css"), "utf8");

  /** The names of 0.1.1. A product may override any of them, so none may be dropped or renamed. */
  const NAMES_OF_0_1 = [
    "--nt-border-width",
    "--nt-border-width-strong",
    "--nt-color-accent",
    "--nt-color-accent-hover",
    "--nt-color-accent-surface",
    "--nt-color-bg",
    "--nt-color-border",
    "--nt-color-border-strong",
    "--nt-color-border-subtle",
    "--nt-color-danger",
    "--nt-color-danger-hover",
    "--nt-color-danger-surface",
    "--nt-color-focus",
    "--nt-color-null",
    "--nt-color-on-accent",
    "--nt-color-on-danger",
    "--nt-color-rule",
    "--nt-color-selection",
    "--nt-color-success",
    "--nt-color-success-surface",
    "--nt-color-surface",
    "--nt-color-surface-hover",
    "--nt-color-surface-raised",
    "--nt-color-surface-sunken",
    "--nt-color-text",
    "--nt-color-text-muted",
    "--nt-color-text-subtle",
    "--nt-color-type-boolean",
    "--nt-color-type-boolean-surface",
    "--nt-color-type-decimal",
    "--nt-color-type-decimal-surface",
    "--nt-color-type-integer",
    "--nt-color-type-integer-surface",
    "--nt-color-type-nested",
    "--nt-color-type-nested-surface",
    "--nt-color-type-temporal",
    "--nt-color-type-temporal-surface",
    "--nt-color-type-text",
    "--nt-color-type-text-surface",
    "--nt-color-warning",
    "--nt-color-warning-surface",
    "--nt-focus-offset",
    "--nt-focus-width",
    "--nt-font-family",
    "--nt-font-family-mono",
    "--nt-font-features",
    "--nt-font-features-data",
    "--nt-font-line-height",
    "--nt-font-line-height-tight",
    "--nt-font-size-2xl",
    "--nt-font-size-lg",
    "--nt-font-size-md",
    "--nt-font-size-sm",
    "--nt-font-size-xl",
    "--nt-font-size-xs",
    "--nt-font-tracking-caps",
    "--nt-font-tracking-wide",
    "--nt-font-weight-medium",
    "--nt-font-weight-regular",
    "--nt-font-weight-strong",
    "--nt-motion-ease",
    "--nt-motion-fast",
    "--nt-motion-medium",
    "--nt-motion-slow",
    "--nt-notice-gap",
    "--nt-notice-inset-block",
    "--nt-notice-inset-inline",
    "--nt-notice-width",
    "--nt-notice-z",
    "--nt-radius-full",
    "--nt-radius-md",
    "--nt-radius-sm",
    "--nt-shadow-overlay",
    "--nt-shadow-raised",
    "--nt-size-control",
    "--nt-size-control-lg",
    "--nt-size-control-xl",
    "--nt-size-glyph",
    "--nt-size-icon",
    "--nt-size-icon-lg",
    "--nt-size-progress",
    "--nt-size-touch",
    "--nt-size-type-badge",
    "--nt-space-0-5",
    "--nt-space-1",
    "--nt-space-1-5",
    "--nt-space-12",
    "--nt-space-2",
    "--nt-space-2-5",
    "--nt-space-3",
    "--nt-space-4",
    "--nt-space-5",
    "--nt-space-6",
    "--nt-space-8",
  ];

  it("keeps every name a product may already override", () => {
    const declared = new Set([...css.matchAll(/(--nt-[\w-]+)\s*:/g)].map((match) => match[1]));
    expect(NAMES_OF_0_1.filter((name) => !declared.has(name))).toEqual([]);
  });
});
