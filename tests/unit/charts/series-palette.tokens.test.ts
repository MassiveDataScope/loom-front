import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ColourDistance, VISIONS } from "../../support/colour-distance";
import { ThemeColours, THEMES } from "../../support/theme-colours";

const colours = new ThemeColours(
  readFileSync(join(import.meta.dirname, "..", "..", "..", "src", "ui", "tokens.css"), "utf8"),
);

const SERIES = [1, 2, 3, 4, 5, 6, 7, 8].map((slot) => `--nt-color-series-${slot}`);
const OTHER = "--nt-color-series-other";
/** Where a chart draws its marks: the page, a panel and its chrome. The library draws none on a floating layer. */
const CHART_GROUNDS = ["--nt-color-canvas", "--nt-color-bg", "--nt-color-surface"];
/** WCAG 1.4.11: a graphical object needed to understand the content. */
const MARK_CONTRAST = 3;
/** The floor R9 validated: neighbours stay apart with a red–green deficiency; a dash pattern tells them apart too. */
const DEFICIENT_NEIGHBOURS = 8;
/** Typical vision reads neighbouring series apart at a glance, well above the deficient floor. */
const TYPICAL_NEIGHBOURS = 15;
/** Not mistaken at a glance for a state, the action or the brand; a state always carries an icon or a texture too. */
const APART_FROM_MEANING = 10;
const MEANINGS = ["success", "warning", "danger", "info", "accent", "brand"].map((name) => `--nt-color-${name}`);

describe("series colour tokens (FR-040, FR-041)", () => {
  it.each(THEMES)("keeps every series at 3:1 or more on the grounds of a chart, in the %s theme", (theme) => {
    for (const series of [...SERIES, OTHER]) {
      for (const ground of CHART_GROUNDS) {
        expect(colours.contrast(series, ground, theme), `${series} on ${ground}`).toBeGreaterThanOrEqual(MARK_CONTRAST);
      }
    }
  });

  it.each(THEMES.flatMap((theme) => VISIONS.map((vision) => [theme, vision] as const)))(
    "keeps neighbouring series apart in the %s theme, %s",
    (theme, vision) => {
      const distance = new ColourDistance(vision);
      const least = vision === "typical" ? TYPICAL_NEIGHBOURS : DEFICIENT_NEIGHBOURS;
      SERIES.slice(1).forEach((series, index) => {
        const neighbour = SERIES[index]!;
        const apart = distance.between(colours.colour(series)[theme], colours.colour(neighbour)[theme]);
        expect(apart, `${series} and ${neighbour}`).toBeGreaterThanOrEqual(least);
      });
    },
  );

  it.each(THEMES)("keeps every series away from state, action and brand colours, in the %s theme", (theme) => {
    const distance = new ColourDistance("typical");
    for (const series of SERIES) {
      for (const meaning of MEANINGS) {
        const apart = distance.between(colours.colour(series)[theme], colours.colour(meaning)[theme]);
        expect(apart, `${series} and ${meaning}`).toBeGreaterThanOrEqual(APART_FROM_MEANING);
      }
    }
  });
});
