import type { CSSProperties } from "react";
import type { ChartLabels } from "./labels.js";
import type { ReferenceLine } from "./series.js";
import type { SeriesStyle } from "./series-palette.js";
import styles from "./Chart.module.css";

export interface SwatchProps {
  readonly paint: string;
  readonly dash: string;
}

/** A short line drawn as a series is. */
export function Swatch({ paint, dash }: Readonly<SwatchProps>) {
  return (
    <svg className={styles.swatch} style={{ "--nt-chart-paint": paint } as CSSProperties} aria-hidden="true">
      <line x1="0" x2="100%" y1="50%" y2="50%" strokeDasharray={dash || undefined} />
    </svg>
  );
}

export interface ChartLegendProps {
  readonly series: readonly SeriesStyle[];
  readonly references: readonly ReferenceLine[];
  readonly labels: ChartLabels;
}

/** Names the series, when there are several, and the reference lines. */
export function ChartLegend({ series, references, labels }: Readonly<ChartLegendProps>) {
  const named = series.length > 1 ? series : [];
  if (named.length === 0 && references.length === 0) return null;
  return (
    <ul className={styles.legend} aria-label={labels.legend}>
      {named.map(({ column, label, paint, dash }) => (
        <li key={column}>
          <Swatch paint={paint} dash={dash} />
          {label}
        </li>
      ))}
      {references.map(({ label, value }) => (
        <li key={`reference-${label}`}>
          <Swatch paint="var(--nt-color-text-muted)" dash="2 3" />
          {label}: {labels.formatNumber(value)}
        </li>
      ))}
    </ul>
  );
}
