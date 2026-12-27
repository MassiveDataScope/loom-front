import { describe, expect, it } from "vitest";
import type { ChartSeries } from "../../../src/charts/series";
import { SeriesPalette } from "../../../src/charts/series-palette";

const series = (...columns: string[]): ChartSeries[] => columns.map((column) => ({ column, label: column }));
const paints = (palette: SeriesPalette, list: readonly ChartSeries[]) =>
  palette.styles(list).map((style) => style.paint);

describe("SeriesPalette", () => {
  it("draws a single series in ink, solid", () => {
    expect(new SeriesPalette().styles(series("a"))).toEqual([
      { column: "a", label: "a", paint: "var(--nt-color-text)", dash: "" },
    ]);
  });

  it("gives each series of several its colour and its own dash pattern", () => {
    const styles = new SeriesPalette().styles(series("a", "b", "c"));

    expect(styles.map((style) => style.paint)).toEqual([
      "var(--nt-color-series-1)",
      "var(--nt-color-series-2)",
      "var(--nt-color-series-3)",
    ]);
    expect(new Set(styles.map((style) => style.dash)).size).toBe(3);
  });

  it("keeps each series' colour when another is hidden, even with one left (FR-042)", () => {
    const palette = new SeriesPalette();
    palette.styles(series("a", "b", "c"));

    expect(paints(palette, series("c"))).toEqual(["var(--nt-color-series-3)"]);
    expect(paints(palette, series("c", "a"))).toEqual(["var(--nt-color-series-3)", "var(--nt-color-series-1)"]);
  });

  it("never repeats a colour: from the ninth series on, the neutral one (FR-043)", () => {
    const drawn = paints(new SeriesPalette(), series(..."abcdefghij".split("")));

    expect(new Set(drawn.slice(0, 8)).size).toBe(8);
    expect(drawn.slice(8)).toEqual(["var(--nt-color-series-other)", "var(--nt-color-series-other)"]);
  });

  it("takes a fixed colour, by number or token, and does not hand that number to another series", () => {
    const list: ChartSeries[] = [
      { column: "a", label: "a" },
      { column: "b", label: "b", color: 1 },
      { column: "c", label: "c", color: "--brand-teal" },
    ];

    expect(paints(new SeriesPalette(), list)).toEqual([
      "var(--nt-color-series-2)",
      "var(--nt-color-series-1)",
      "var(--brand-teal)",
    ]);
  });
});
