import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EVERY_SURFACE, ThemeColours, THEMES } from "../../support/theme-colours";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const tokens = readFileSync(join(ROOT, "src/ui/tokens.css"), "utf8");
const TYPE_FAMILIES = ["integer", "decimal", "text", "temporal", "boolean", "nested"];

/** What each colour needs over every surface: 4.5:1 to be read, 3:1 to be seen. */
const LEAST_CONTRAST: Record<string, number> = {
  "--nt-color-text": 4.5,
  "--nt-color-text-muted": 4.5,
  "--nt-color-text-subtle": 4.5,
  "--nt-color-accent": 4.5,
  "--nt-color-info": 4.5,
  "--nt-color-success": 4.5,
  "--nt-color-warning": 4.5,
  "--nt-color-danger": 4.5,
  "--nt-color-brand": 3,
  "--nt-color-focus": 3,
  "--nt-color-border-strong": 3,
};

describe.each(["massivedata", "invented"])("the %s brand of the playground", (brand) => {
  const css = readFileSync(join(ROOT, "playground/brands", `${brand}.css`), "utf8");
  const colours = new ThemeColours(tokens).overriddenBy(css);

  it("only sets variables the library declares", () => {
    const names = [...css.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1] ?? "");
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => !tokens.includes(`${name}:`))).toEqual([]);
  });

  it.each(Object.entries(LEAST_CONTRAST))("keeps %s at %s:1 or more on every surface", (name, minimum) => {
    for (const ground of EVERY_SURFACE)
      for (const theme of THEMES)
        expect(colours.contrast(name, ground, theme), `${ground}, ${theme}`).toBeGreaterThanOrEqual(minimum);
  });

  it("keeps a label on the main action readable", () => {
    for (const fill of ["--nt-color-accent", "--nt-color-accent-hover"])
      for (const theme of THEMES)
        expect(colours.contrast("--nt-color-on-accent", fill, theme), `${fill}, ${theme}`).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the brand's hue clear of danger and of the data types", () => {
    for (const theme of THEMES) {
      expect(colours.hueDistance("--nt-color-danger", "--nt-color-brand", theme), theme).toBeGreaterThanOrEqual(30);
      for (const family of TYPE_FAMILIES)
        expect(
          colours.hueDistance(`--nt-color-type-${family}`, "--nt-color-brand", theme),
          `${family}, ${theme}`,
        ).toBeGreaterThanOrEqual(25);
    }
  });

  it("keeps a hovered control apart from the ground of a menu (>= 1.1:1)", () => {
    for (const theme of THEMES) {
      expect(
        colours.contrast("--nt-color-surface-hover", "--nt-color-surface-raised", theme),
        theme,
      ).toBeGreaterThanOrEqual(1.1);
    }
  });
});
