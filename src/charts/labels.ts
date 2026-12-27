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
  /** What a histogram counts in an interval. */
  readonly count: string;
  readonly intervals: string;
  readonly references: string;
  /** The sum of a stacked bar. */
  readonly total: string;
  /** What is said, before what is drawn, when the rows cannot be drawn. */
  readonly refused: string;
  /** Said before the change of a figure the product judges good, or bad. */
  readonly better: string;
  readonly worse: string;
  /** The names of the two things a range chart draws. */
  readonly typical: string;
  readonly range: string;
  /** A minimum and a maximum, as their own texts. */
  rangeOf(min: string, max: string): string;
  /** Said where the range would be when its minimum is above its maximum. */
  readonly invertedRange: string;
  /** What is read out on reaching a point of a range chart: the typical value and then the range. */
  withRange(value: string, range: string): string;
  /** Said under a range chart with rows whose minimum is above their maximum. */
  invertedRows(rows: number): string;
  /** What the product is told of such a row. It must not carry the values. */
  rangeInverted(row: number, column: string): string;
  /** What is read out after a point of a stacked bar. */
  announceTotal(announced: string, total: string): string;
  /** A share of a whole, out of 100. */
  formatShare(percent: number): string;
  /** A value with its share of its bar. */
  withShare(value: string, share: string): string;
  /** The column of the table with the shares of a series. */
  shareColumn(series: string): string;
  /** Why stacked bars are refused. It must not carry the value. */
  negativeInStack(row: number, column: string): string;
  /** What is read out on reaching a point. */
  announce(xName: string, x: string, series: string, value: string): string;
  /** An interval of values; its end belongs to it only when `includesTo`. */
  interval(from: number, to: number, includesTo: boolean): string;
  /** How many rows a histogram left out. */
  excluded(rows: number): string;
  /** A number on an axis, of a reference line or of an interval. */
  formatNumber(value: number): string;
  /** An instant on a time axis. Without it, UTC in the reader's language, as fine as the axis is short. */
  readonly formatTime?: (value: Date) => string;
  /** The texts of the table of the same rows. */
  readonly table?: Partial<GridLabels>;
}

const NUMBERS = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 });

const SHARES = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });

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
  count: "Count",
  intervals: "Intervals",
  interval: (from, to, includesTo) => `[${NUMBERS.format(from)}, ${NUMBERS.format(to)}${includesTo ? "]" : ")"}`,
  excluded: (rows) => `Rows left out, with no number to count: ${NUMBERS.format(rows)}`,
  references: "Reference lines",
  better: "Better",
  worse: "Worse",
  typical: "Typical",
  range: "Range",
  rangeOf: (min, max) => `${min} – ${max}`,
  invertedRange: "minimum above maximum",
  withRange: (value, range) => `${value}, range ${range}`,
  invertedRows: (rows) => `Rows with a minimum above the maximum, drawn with no range: ${NUMBERS.format(rows)}`,
  rangeInverted: (row, column) => `Row ${row}, column "${column}" holds a minimum above its maximum`,
  total: "Total",
  refused: "These rows cannot be drawn",
  announceTotal: (announced, total) => `${announced}. Total: ${total}`,
  formatShare: (percent) => SHARES.format(percent / 100),
  withShare: (value, share) => `${value} (${share})`,
  shareColumn: (series) => `${series}, share`,
  negativeInStack: (row, column) => `Row ${row}, column "${column}" is negative, so the total of its bar would mislead`,
  announce: (xName, x, series, value) => `${xName} ${x}. ${series}: ${value}`,
  formatNumber: (value) => NUMBERS.format(value),
};
