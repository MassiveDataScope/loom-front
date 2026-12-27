import type { GridLabels } from "../grid/labels.js";

/** Every text of a chart's own. A product replaces any of them. */
export interface ChartLabels {
  /** What kind of thing the focusable plot is, after its name. */
  readonly roleDescription: string;
  readonly keyboardHint: string;
  readonly idle: string;
  readonly running: string;
  readonly empty: string;
  readonly incomplete: string;
  readonly truncated: string;
  readonly overBudget: string;
  readonly failed: string;
  readonly cancelled: string;
  readonly showTable: string;
  readonly hideTable: string;
  readonly legend: string;
  readonly references: string;
  /** What is read out on reaching a point. */
  announce(xName: string, x: string, series: string, value: string): string;
  /** A number on an axis or of a reference line. */
  formatNumber(value: number): string;
  /** An instant on a time axis. Without it, the axis shows UTC in English, at the grain of its span. */
  readonly formatTime?: (value: Date) => string;
  /** The texts of the table of the same rows. */
  readonly table?: Partial<GridLabels>;
}

const NUMBERS = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 });

export const DEFAULT_CHART_LABELS: ChartLabels = {
  roleDescription: "chart",
  keyboardHint: "Left and right arrows move along the points, up and down change series, Enter selects.",
  idle: "No data yet",
  running: "Loading data",
  empty: "There is no data to draw",
  incomplete: "Partial data: it ended early, the drawing is not the whole answer",
  truncated: "Row limit reached: only the first rows are drawn",
  overBudget: "Memory limit reached: only the rows that fit are drawn",
  failed: "Loading failed: the drawing, if any, is not the whole answer",
  cancelled: "Cancelled: the drawing, if any, is not the whole answer",
  showTable: "Show table",
  hideTable: "Hide table",
  legend: "Legend",
  references: "Reference lines",
  announce: (xName, x, series, value) => `${xName} ${x}. ${series}: ${value}`,
  formatNumber: (value) => NUMBERS.format(value),
};
