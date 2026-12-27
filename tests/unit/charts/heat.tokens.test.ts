import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ColourDistance, VISIONS } from "../../support/colour-distance";
import { ThemeColours, THEMES } from "../../support/theme-colours";

const colours = new ThemeColours(
  readFileSync(join(import.meta.dirname, "..", "..", "..", "src", "ui", "tokens.css"), "utf8"),
);

const STEPS = [1, 2, 3, 4, 5].map((step) => `--nt-color-heat-${step}`);
const NONE = "--nt-color-heat-none";
const CHART_GROUNDS = ["--nt-color-canvas", "--nt-color-bg", "--nt-color-surface"];
const MEANINGS = ["success", "warning", "danger", "info", "brand"].map((name) => `--nt-color-${name}`);
/** Neighbouring steps stay apart with a red–green deficiency. */
const NEIGHBOURS = 8;
/** In grays, as on paper: the contrast between neighbouring steps. */
const GRAY_STEP = 1.25;
/** The floor of the dataviz validator for the palest end of an ordinal ramp. */
const PALEST = 2;

const pairs = STEPS.slice(1).map((step, index) => [STEPS[index]!, step] as const);

describe("heat colour tokens (FR-056)", () => {
  it.each(THEMES)("runs from nearest the ground to farthest, evenly one way, in the %s theme", (theme) => {
    for (const ground of CHART_GROUNDS) {
      const contrasts = STEPS.map((step) => colours.contrast(step, ground, theme));
      expect(contrasts).toEqual([...contrasts].sort((one, other) => one - other));
      expect(contrasts[0], `palest on ${ground}`).toBeGreaterThanOrEqual(PALEST);
    }
  });

  it.each(THEMES)("keeps neighbouring steps apart in every vision and in grays, in the %s theme", (theme) => {
    for (const [lower, upper] of pairs) {
      expect(colours.contrast(lower, upper, theme), `${lower} and ${upper}`).toBeGreaterThanOrEqual(GRAY_STEP);
      for (const vision of VISIONS) {
        const apart = new ColourDistance(vision).between(colours.colour(lower)[theme], colours.colour(upper)[theme]);
        expect(apart, `${lower} and ${upper}, ${vision}`).toBeGreaterThanOrEqual(NEIGHBOURS);
      }
    }
  });

  it.each(THEMES)("is one hue, away from the hues of the states and the brand, in the %s theme", (theme) => {
    for (const step of STEPS) {
      expect(colours.hueDistance(step, STEPS[0]!, theme), step).toBeLessThanOrEqual(15);
      for (const meaning of MEANINGS) {
        expect(colours.hueDistance(step, meaning, theme), `${step} and ${meaning}`).toBeGreaterThanOrEqual(30);
      }
    }
  });

  it.each(THEMES)("draws the cell with no data at 3:1 against the ground, in the %s theme", (theme) => {
    for (const ground of CHART_GROUNDS) {
      expect(colours.contrast(NONE, ground, theme), ground).toBeGreaterThanOrEqual(3);
    }
  });
});
