import type { ChartDetailContent } from "./chart-model.js";
import type { DetailAnchor } from "./detail-anchor.js";
import { Swatch } from "./ChartLegend.js";
import type { ChartLabels } from "./labels.js";
import type { ReferenceLine } from "./series.js";
import styles from "./Chart.module.css";

export interface ChartDetailProps {
  readonly anchor: DetailAnchor;
  readonly content: ChartDetailContent;
  readonly references: readonly ReferenceLine[];
  readonly labels: ChartLabels;
}

/** A long instant breaks before its time, never inside its date. */
function Unbroken({ text }: Readonly<{ text: string }>) {
  return text.split(/(?=T\d)/).map((part) => (
    <span className={styles.unbroken} key={part}>
      {part}
    </span>
  ));
}

/** The exact values of an element. Seen only: the announcement and the table say the same to assistive technology. */
export function ChartDetail({ anchor, content, references, labels }: Readonly<ChartDetailProps>) {
  return (
    <div
      className={styles.detail}
      style={{ left: anchor.left, top: anchor.top }}
      data-side={anchor.side}
      data-above={anchor.isAbove}
      data-testid="chart-detail"
      aria-hidden="true"
    >
      <p className={styles.detailTitle}>
        {content.name}{" "}
        <strong>
          <Unbroken text={content.at} />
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
        {content.facts?.map(({ label, value }) => (
          <li key={`fact-${label}`}>
            <span className={styles.detailName}>{label}</span>
            <strong className={styles.detailValue}>
              <Unbroken text={value} />
            </strong>
          </li>
        ))}
        {content.total === undefined ? null : (
          <li>
            <span className={styles.detailName}>{labels.total}</span>
            <strong className={styles.detailValue}>{content.total}</strong>
          </li>
        )}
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
