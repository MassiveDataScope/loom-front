import { useMemo } from "react";
import type { GridLabels } from "../grid/labels.js";
import { durationTextOf } from "./duration.js";

/** Every text of a chart's own. A product replaces any of them. */
export interface ChartLabels {
  /** What kind of thing the focusable plot is, after its name. */
  readonly roleDescription: string;
  readonly keyboardHint: string;
  readonly idle: string;
  /** Added to the hint of a chart whose span can be chosen. */
  readonly spanHint: string;
  /** The button that leaves a span. */
  readonly showAll: string;
  /** Said under a chart whose span holds no point. */
  readonly emptySpan: string;
  /** What is read out while a span is extended with the keys, its ends as their own texts. */
  announceSpan(from: string, to: string): string;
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
  /** Why a pile whose total is past the largest number is refused. */
  totalTooLarge(row: number, column: string): string;
  /** The keyboard of a chart read cell by cell. */
  readonly gridKeyboardHint: string;
  /** The name of the list that says what each colour of a heatmap covers. */
  readonly scale: string;
  /** A cell with no row, or with no value. */
  readonly noData: string;
  /** Said under a heatmap with rows that have no column or no row to go in. */
  leftOutOfGrid(rows: number): string;
  /** Why a heatmap is refused: two rows for one cell. */
  repeatedCell(row: number, column: string): string;
  /** Why a heatmap is refused: its categories make more cells than can be drawn. */
  tooManyCells(row: number, column: string): string;
  /** The keyboard of a state timeline. */
  readonly timelineKeyboardHint: string;
  /** The names of what the detail of a span says of it. */
  readonly startsAt: string;
  readonly endsAt: string;
  readonly duration: string;
  /** In place of the end of a span that has none yet. */
  readonly stillRunning: string;
  /** A length of time, in milliseconds. */
  formatDuration(milliseconds: number): string;
  /** What is read out of a span: its ends and, when it is known, how long it took. */
  spanOf(start: string, end: string, duration?: string): string;
  /** What the product is told of a span that ends before it starts. It must not carry the values. */
  endsBeforeStart(row: number, column: string): string;
  /** Said under a timeline with such rows. */
  endBeforeStartRows(rows: number): string;
  /** Said under a timeline with rows that have no lane or no start. */
  timelineLeftOut(rows: number): string;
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
  totalTooLarge: (row, column) => `Row ${row}, column "${column}" makes the total of its bar too large to draw`,
  gridKeyboardHint: "The four arrows move by cell, Home and End go to the ends of a row, Enter selects.",
  scale: "Scale",
  noData: "No data",
  leftOutOfGrid: (rows) => `Rows left out, with no place in the grid: ${NUMBERS.format(rows)}`,
  repeatedCell: (row, column) => `Row ${row}, column "${column}" repeats a cell already given`,
  tooManyCells: (row, column) => `Row ${row}, column "${column}" makes more cells than can be drawn`,
  timelineKeyboardHint:
    "Left and right arrows move along a lane, up and down to the nearest span of another lane, Enter selects.",
  startsAt: "Start",
  endsAt: "End",
  duration: "Duration",
  stillRunning: "Still running",
  formatDuration: (milliseconds) => durationTextOf(milliseconds),
  spanOf: (start, end, duration) => `${start} to ${end}${duration === undefined ? "" : `, ${duration}`}`,
  endsBeforeStart: (row, column) => `Row ${row}, column "${column}" ends before it starts`,
  endBeforeStartRows: (rows) => `Rows that end before they start, not drawn: ${NUMBERS.format(rows)}`,
  timelineLeftOut: (rows) => `Rows left out, with no lane or no start: ${NUMBERS.format(rows)}`,
  announce: (xName, x, series, value) => `${xName} ${x}. ${series}: ${value}`,
  spanHint: "Shift with Left, Right, Home or End marks a span, Enter shows it, Escape drops it.",
  showAll: "Show all",
  emptySpan: "No points in this span",
  announceSpan: (from, to) => `From ${from} to ${to}`,
  formatNumber: (value) => NUMBERS.format(value),
};

/** The texts of a chart: the default ones, under those the product replaces. */
export function useChartLabels(overrides: Partial<ChartLabels> | undefined): ChartLabels {
  return useMemo(() => ({ ...DEFAULT_CHART_LABELS, ...overrides }), [overrides]);
}
