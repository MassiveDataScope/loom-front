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
    expect(css.rule(".panel[data-flush] > .body")).toMatch(/padding:\s*0/);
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
    expect(css.rule('.wrapper[data-framed="false"] > .notice')).toMatch(
      /margin:\s*var\(--nt-space-3\) var\(--nt-space-3\) var\(--nt-space-2\)/,
    );
  });
});

describe("the notice region on a phone", () => {
  const css = CssModule.read("src/ui/NoticeRegion.module.css");
  const tokens = CssModule.read("src/ui/tokens.css").text;

  it("keeps clear of the screen's safe areas, and of its edges by the usual space where there are none", () => {
    expect(tokens).toMatch(
      /--nt-notice-inset-block:\s*max\(var\(--nt-space-4\),\s*env\(safe-area-inset-bottom, 0px\)\);/,
    );
    expect(tokens).toMatch(
      /--nt-notice-inset-inline:\s*max\(var\(--nt-space-4\),\s*env\(safe-area-inset-left, 0px\),\s*env\(safe-area-inset-right, 0px\)\);/,
    );
    expect(css.rule(".region")).toMatch(/inset-block-end:\s*var\(--nt-notice-inset-block\)/);
    expect(css.rule(".region")).toMatch(/inset-inline-end:\s*var\(--nt-notice-inset-inline\)/);
  });

  it("never draws a notice wider than the room between the two side insets", () => {
    expect(tokens).toMatch(
      /--nt-notice-width:\s*min\(22\.5rem,\s*calc\(100vw - 2 \* var\(--nt-notice-inset-inline\)\)\);/,
    );
  });

  it("gives the close button and the action a touch target of 44 px, only where the pointer is coarse", () => {
    const coarse = /@media \(pointer: coarse\)\s*\{([\s\S]*?\})\s*\}/.exec(css.text)?.[1] ?? "";

    expect(tokens).toMatch(/--nt-size-touch:\s*2\.75rem;/);
    expect(coarse).toMatch(
      /\.item \.close\s*\{[^}]*inline-size:\s*var\(--nt-size-touch\)[^}]*min-block-size:\s*var\(--nt-size-touch\)/,
    );
    expect(coarse).toMatch(
      /\.item \.action\s*\{[^}]*min-inline-size:\s*var\(--nt-size-touch\)[^}]*min-block-size:\s*var\(--nt-size-touch\)/,
    );
    expect(css.rule(".item .close")).toMatch(/inline-size:\s*var\(--nt-size-control\)/);
  });
});
