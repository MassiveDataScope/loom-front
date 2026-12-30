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

describe("a button", () => {
  const css = CssModule.read("src/ui/Button.module.css");

  it("is a capsule whose outline is strong enough to see (>= 3:1)", () => {
    expect(css.rule(".button")).toMatch(/border-radius:\s*var\(--nt-radius-full\)/);
    expect(css.rule(".button")).toMatch(/border:[^;]*var\(--nt-color-border-strong\)/);
  });

  it("says danger with its outline and its text, never a fill that competes with the main action", () => {
    const danger = css.rule('.button[data-variant="danger"]');
    expect(danger).toMatch(/border-color:\s*var\(--nt-color-danger\)/);
    expect(danger).toMatch(/(^|;|\s)color:\s*var\(--nt-color-danger\)/);
    expect(danger).not.toMatch(/background/);
  });
});

describe("a tone", () => {
  const bar = CssModule.read("src/ui/StatusBar.module.css");
  const notices = CssModule.read("src/ui/NoticeRegion.module.css");

  it.each(["success", "warning", "danger"])(
    "shows %s in a status bar as a small mark, with no box around it",
    (tone) => {
      expect(bar.rule(`.bar[data-tone="${tone}"]::before`)).toMatch(
        new RegExp(`background:\\s*var\\(--nt-color-${tone}\\)`),
      );
      expect(bar.rule(".bar")).not.toMatch(/border|background/);
    },
  );

  it("prints the status mark, which browsers leave out with the backgrounds", () => {
    expect(bar.rule(".bar::before")).toMatch(/print-color-adjust:\s*exact/);
  });

  it.each([
    ["info", "info"],
    ["success", "success"],
    ["warning", "warning"],
    ["error", "danger"],
  ])("shows a notice's %s in its icon and the icon's ground", (tone, colour) => {
    const icon = notices.rule(`.item[data-tone="${tone}"] .tone`);
    expect(icon).toMatch(new RegExp(`(^|\\s)color:\\s*var\\(--nt-color-${colour}\\)`));
    expect(icon).toMatch(new RegExp(`background:\\s*var\\(--nt-color-${colour}-surface\\)`));
  });

  it("draws no side stripe on a notice", () => {
    expect(notices.text).not.toMatch(/border-inline-start/);
  });
});

describe("the surfaces' shared corner", () => {
  it.each([
    ["src/ui/Panel.module.css", ".panel"],
    ["src/ui/Dialog.module.css", ".dialog"],
    ["src/ui/NoticeRegion.module.css", ".item"],
    ["src/ui/ErrorMessage.module.css", ".message"],
    ["src/grid/ResultsGrid.module.css", ".scroll"],
    ["src/grid/ResultsGrid.module.css", ".notice"],
    ["src/grid/ResultsGrid.module.css", ".detail"],
    ["src/ui/DataTable.module.css", ".frame"],
  ])("rounds %s %s alike", (path, selector) => {
    expect(CssModule.read(path).rule(selector)).toMatch(/border-radius:\s*var\(--nt-radius-md\)/);
  });
});

describe("a title", () => {
  it.each(["src/ui/Panel.module.css", "src/ui/EmptyState.module.css"])("in %s takes the face of titles", (path) => {
    expect(CssModule.read(path).rule(".title")).toMatch(/font-family:\s*var\(--nt-font-family-heading\)/);
  });
});

describe("a panel", () => {
  const css = CssModule.read("src/ui/Panel.module.css");

  it("casts no shadow: only floating things do", () => {
    expect(css.rule(".panel")).not.toMatch(/box-shadow/);
  });

  it("draws no line under its header, which wraps when its actions do not fit", () => {
    expect(css.rule(".header")).not.toMatch(/border/);
    expect(css.rule(".header")).toMatch(/flex-wrap:\s*wrap/);
    expect(css.rule(".actions")).toMatch(/flex-wrap:\s*wrap/);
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

  it("draws its rows plain: no ruling behind the data and no stripe of the type's colour on a column", () => {
    expect(css.text).not.toMatch(/gradient/);
    expect(css.text).not.toMatch(/--nt-color-type-(?!boolean\))/);
  });

  it("tells a missing value from a false by its shape, a dash and not a ring, drawn as a line that forced colours and paper keep", () => {
    const missing = css.rule('.cell[data-kind="null"]::before');
    expect(missing).toMatch(
      /border-block-start:\s*var\(--nt-border-width-strong\) solid var\(--nt-color-text-subtle\)/,
    );
    expect(missing).not.toMatch(/border-radius|block-size:\s*var\(--nt-size-glyph\)|background/);
    expect(css.rule('.cell[data-value="true"]::before,\n.cell[data-value="false"]::before')).toMatch(
      /border-radius:\s*var\(--nt-radius-full\)/,
    );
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
