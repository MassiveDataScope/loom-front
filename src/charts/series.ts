/** A colour a series may be fixed to: one of the eight series colours, by number, or any colour token. */
export type ChartColor = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | `--${string}`;

/** A column of values drawn as one series. */
export interface ChartSeries {
  readonly column: string;
  readonly label: string;
  /** Without it, the chart hands out the series colours in the order it first sees each column. */
  readonly color?: ChartColor;
}

/** A state a span of a timeline may be in, as the product describes it. */
export interface ChartState {
  /** As the rows hold it. */
  readonly value: string;
  readonly label: string;
  readonly tone: "neutral" | "info" | "success" | "warning" | "danger";
  /** Tells the state apart without colour. */
  readonly texture: "solid" | "diagonal" | "dense" | "dots";
}

/** A named value drawn across the chart, such as a target or a limit. */
export interface ReferenceLine {
  readonly label: string;
  readonly value: number;
}

/** Rows a chart cannot draw as they are, told to the product without any of their values. */
export interface ChartProblem {
  readonly kind:
    "negative_in_stack" | "total_overflow" | "range_inverted" | "repeated_cell" | "too_many_cells" | "end_before_start";
  /** The row, counted from 0 in the whole result, rows that already left a live source included. */
  readonly row: number;
  /** The column at fault; for an inverted range, its minimum. */
  readonly column: string;
  readonly message: string;
}

/** A row a person picked: its series, and the row of the source as it was numbered then. */
export interface RowSelection {
  readonly kind: "row";
  /** The column drawn; in a scatter chart with groups, the group's name. */
  readonly series: string;
  readonly row: number;
}

/**
 * An interval of values a person picked, with how many values it holds. `from` belongs to it; `to` belongs to it only
 * when `includesTo`, which is so for the last interval, so that the intervals cover every value once.
 */
export interface IntervalSelection {
  readonly kind: "interval";
  readonly from: number;
  readonly to: number;
  readonly count: number;
  readonly includesTo: boolean;
}

/** What a person picked. */
export type ChartSelection = RowSelection | IntervalSelection;
