import { Swatch } from "./ChartLegend.js";
import type { ChartLabels } from "./labels.js";
import type { ReferenceLine } from "./series.js";
import type { SeriesStyle } from "./series-palette.js";
import styles from "./Chart.module.css";

export interface ChartDetailValue extends SeriesStyle {
  readonly value: string;
  readonly isActive: boolean;
}

export interface ChartDetailProps {
  /** Where the point is, in pixels from the left of the plot. */
  readonly left: number;
  /** Which side of the point the box sits on, so that it stays inside the plot. */
  readonly side: "start" | "end";
  readonly xName: string;
  readonly x: string;
  readonly values: readonly ChartDetailValue[];
  readonly references: readonly ReferenceLine[];
  readonly labels: ChartLabels;
}

/** The exact values at one x. Seen only: the announcement and the table say the same to assistive technology. */
export function ChartDetail({ left, side, xName, x, values, references, labels }: Readonly<ChartDetailProps>) {
  return (
    <div className={styles.detail} style={{ left }} data-side={side} data-testid="chart-detail" aria-hidden="true">
      <p className={styles.detailTitle}>
        {xName} <strong>{x}</strong>
      </p>
      <ul>
        {values.map(({ column, label, value, paint, dash, isActive }) => (
          <li key={column} data-active={isActive}>
            <Swatch paint={paint} dash={dash} />
            <span className={styles.detailName}>{label}</span>
            <strong className={styles.detailValue}>{value}</strong>
          </li>
        ))}
        {references.map(({ label, value }) => (
          <li key={`reference-${label}`}>
            <Swatch paint="var(--nt-color-text-muted)" dash="2 3" />
            <span className={styles.detailName}>{label}</span>
            <strong className={styles.detailValue}>{labels.formatNumber(value)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
