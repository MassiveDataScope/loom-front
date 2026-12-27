/** A colour a series may be fixed to: one of the eight series colours, by number, or any colour token. */
export type ChartColor = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | `--${string}`;

/** A column of values drawn as one series. */
export interface ChartSeries {
  readonly column: string;
  readonly label: string;
  /** Without it, the chart hands out the series colours in the order it first sees each column. */
  readonly color?: ChartColor;
}

/** A named value drawn across the chart, such as a target or a limit. */
export interface ReferenceLine {
  readonly label: string;
  readonly value: number;
}

/** What a person picked: the series, by its column, and the row of the source as it was numbered then. */
export interface ChartSelection {
  readonly kind: "row";
  readonly series: string;
  readonly row: number;
}
