import { describe, expect, it } from "vitest";
import { CssModule } from "../../support/css-module";

describe("a disabled button", () => {
  const css = CssModule.read("src/ui/Button.module.css");

  it("is drawn in quiet greys whatever its variant, not by fading its fill: a faded crimson or orange reads as a broken colour", () => {
    const disabled = css.rule(".button[data-variant]:disabled");
    expect(disabled).not.toMatch(/opacity/);
    expect(disabled).toMatch(/background:\s*var\(--nt-color-surface-sunken\)/);
    expect(disabled).toMatch(/border-color:\s*var\(--nt-color-border\)/);
    expect(disabled).toMatch(/color:\s*var\(--nt-color-text-subtle\)/);
  });
});

describe("a panel", () => {
  const css = CssModule.read("src/ui/Panel.module.css");

  it("casts no shadow: only floating things do", () => {
    expect(css.rule(".panel")).not.toMatch(/box-shadow/);
  });

  it("can hold its content edge to edge, so a framed sheet inside it does not draw a second frame", () => {
    expect(css.rule('.panel[data-flush] > .body')).toMatch(/padding:\s*0/);
  });
});

describe("the results grid", () => {
  const css = CssModule.read("src/grid/ResultsGrid.module.css");

  it("shows a column's name as it is spelled, since the analyst types it as is", () => {
    expect(css.rule(".columnName")).not.toMatch(/text-transform/);
  });

  it("can drop its own frame when its container already draws one", () => {
    const bare = css.rule('.wrapper[data-framed="false"] > .scroll');
    expect(bare).toMatch(/border:\s*0/);
    expect(bare).toMatch(/margin:\s*0/);
    expect(bare).toMatch(/border-radius:\s*0 0 calc\(var\(--nt-radius-md\) - var\(--nt-border-width\)\)/);
  });

  it("keeps a status notice off the edges when it has no frame to sit in", () => {
    expect(css.rule('.wrapper[data-framed="false"] > .notice')).toMatch(/margin:\s*var\(--nt-space-3\) var\(--nt-space-3\) var\(--nt-space-2\)/);
  });
});
