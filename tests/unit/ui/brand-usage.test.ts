import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { CssModule } from "../../support/css-module";
import { SourceTree } from "../../support/source-tree";

/** The components' stylesheets, asked which of their rules read a token. */
class ComponentStyles {
  private static readonly ROOT = join(import.meta.dirname, "..", "..", "..");
  private readonly paths = new SourceTree(join(ComponentStyles.ROOT, "src"))
    .files((name) => name.endsWith(".module.css"))
    .map((file) => relative(ComponentStyles.ROOT, file).replaceAll("\\", "/"));

  /** Each as `file selector`. */
  rulesReading(token: string): string[] {
    return this.paths.flatMap((path) =>
      CssModule.read(path)
        .rules()
        .filter((rule) => rule.declarations.includes(`var(${token})`))
        .map((rule) => `${path} ${rule.selector}`),
    );
  }
}

const styles = new ComponentStyles();

describe("the brand colour says where you are, and nothing else", () => {
  it("is drawn only on the active tab, the active row, the chosen facet, the progress bar and the chosen point", () => {
    expect(styles.rulesReading("--nt-color-brand").sort()).toEqual([
      'src/charts/Chart.module.css .marker[data-marker="selected"]',
      'src/grid/ResultsGrid.module.css .row[data-active="true"] .gutter::before',
      'src/ui/DataTable.module.css .row[aria-selected="true"] > :first-child',
      'src/ui/FacetList.module.css .choice[aria-current="true"]::before, .choice[aria-pressed="true"]::before',
      "src/ui/Progress.module.css .indeterminate",
      'src/ui/Tabs.module.css .tab[aria-selected="true"]::before',
    ]);
  });

  it("reaches the focus ring through the focus token, which only focus rules read", () => {
    const focusRules = styles.rulesReading("--nt-color-focus");
    expect(focusRules.length).toBeGreaterThan(0);
    expect(focusRules.filter((rule) => !rule.includes(":focus"))).toEqual([]);
  });
});
