import { describe, expect, it } from "vitest";
import { CssModule } from "../../support/css-module";

const css = CssModule.read("src/ui/StatusSwatch.module.css");
const tokens = CssModule.read("src/ui/tokens.css");

describe("a state glyph inside a swatch", () => {
  it("stays a mark, not a fill: capped at the glyph size token however tall the bar is", () => {
    const glyph = css.rule(".swatch > .glyph");
    expect(glyph).toMatch(/max-inline-size:\s*var\(--nt-size-swatch-glyph\)/);
    expect(glyph).toMatch(/max-block-size:\s*var\(--nt-size-swatch-glyph\)/);
    expect(tokens.text).toMatch(/--nt-size-swatch-glyph:\s*0\.75rem;/);
  });

  it("sits in the middle of a bar once it is smaller than the bar", () => {
    expect(css.rule('.swatch[data-shape="bar"]:has(> .glyph)')).toMatch(/place-items:\s*center/);
  });

  it("leaves a dot inline, so a failed dot sits on the same line as a completed one", () => {
    expect(css.text).not.toMatch(/(^|})\s*\.swatch:has\(/);
  });
});
