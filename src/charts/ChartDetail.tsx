import type { ChartDetailContent } from "./chart-model.js";
import { Swatch } from "./ChartLegend.js";
import type { ChartLabels } from "./labels.js";
import type { ReferenceLine } from "./series.js";
import styles from "./Chart.module.css";

export interface ChartDetailProps {
  /** Where the element is, in pixels from the left of the plot. */
  readonly left: number;
  /** Which side of the element the box sits on, so that it stays inside the plot. */
  readonly side: "start" | "end";
  readonly content: ChartDetailContent;
  readonly references: readonly ReferenceLine[];
  readonly labels: ChartLabels;
}

/** The exact values of an element. Seen only: the announcement and the table say the same to assistive technology. */
export function ChartDetail({ left, side, content, references, labels }: Readonly<ChartDetailProps>) {
  return (
    <div className={styles.detail} style={{ left }} data-side={side} data-testid="chart-detail" aria-hidden="true">
      <p className={styles.detailTitle}>
        {content.name}{" "}
        <strong>
          {/* A long instant breaks before its time, never inside its date. */}
          {content.at.split(/(?=T\d)/).map((part) => (
            <span className={styles.unbroken} key={part}>
              {part}
            </span>
          ))}
        </strong>
      </p>
      <ul>
        {content.values.map(({ column, label, value, paint, dash, glyph, isActive }) => (
          <li key={column} data-active={isActive}>
            <Swatch paint={paint} dash={dash} glyph={glyph} />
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
