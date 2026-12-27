import type { Glyph } from "./marks.js";
import type { ChartSeries } from "./series.js";

/** How a series is drawn: a CSS colour and an SVG dash pattern, empty for a solid line. */
export interface SeriesStyle {
  readonly column: string;
  readonly label: string;
  readonly paint: string;
  readonly dash: string;
  /** The texture of its bars or the shape of its points; absent for a line. */
  readonly glyph?: Glyph;
}

/** Written out whole, so that each token is found where it is used. */
const SERIES_PAINTS = [
  "var(--nt-color-series-1)",
  "var(--nt-color-series-2)",
  "var(--nt-color-series-3)",
  "var(--nt-color-series-4)",
  "var(--nt-color-series-5)",
  "var(--nt-color-series-6)",
  "var(--nt-color-series-7)",
  "var(--nt-color-series-8)",
] as const;
const OTHER_PAINT = "var(--nt-color-series-other)";
const INK = "var(--nt-color-text)";
/** Tells series apart without colour, in print and in forced colours. */
const DASHES = ["", "6 4", "2 3", "10 3 2 3", "12 5", "8 3 2 3 2 3", "3 6", "14 3 6 3"] as const;

/** Hands each series of one chart a colour and a pattern that stay its own for as long as the chart lives. */
export class SeriesPalette {
  /** The number each column got when first seen, counted from 1. */
  private readonly slots = new Map<string, number>();
  private readonly seen = new Set<string>();

  /** @param isFilled - Whether series cover ground, as bars do: a lone one then takes a colour, as ink weighs too much. */
  constructor(private readonly isFilled = false) {}

  /** Which of the patterns a style has, counted from 0: its bars and points take the same place among theirs. */
  static variantOf({ dash }: SeriesStyle): number {
    return Math.max(0, (DASHES as readonly string[]).indexOf(dash));
  }

  styles(series: readonly ChartSeries[]): SeriesStyle[] {
    const fixed = new Set(series.map(({ color }) => color).filter((color) => typeof color === "number"));
    for (const { column } of series) this.seen.add(column);
    return series.map(({ column, label, color }) => {
      if (typeof color === "number") return this.styleOf(column, label, this.paintOf(color), color);
      if (color === undefined && this.seen.size === 1 && !this.isFilled) return { column, label, paint: INK, dash: "" };
      const slot = this.slotOf(column, fixed);
      const paint = color === undefined ? this.paintOf(slot) : `var(${color})`;
      return this.styleOf(column, label, paint, slot);
    });
  }

  private slotOf(column: string, fixed: ReadonlySet<number>): number {
    const held = this.slots.get(column);
    if (held !== undefined && !fixed.has(held)) return held;
    const taken = new Set(this.slots.values());
    let slot = 1;
    while (taken.has(slot) || fixed.has(slot)) slot += 1;
    this.slots.set(column, slot);
    return slot;
  }

  private paintOf(slot: number): string {
    return SERIES_PAINTS[slot - 1] ?? OTHER_PAINT;
  }

  private styleOf(column: string, label: string, paint: string, slot: number): SeriesStyle {
    return { column, label, paint, dash: DASHES[(slot - 1) % DASHES.length]! };
  }
}
