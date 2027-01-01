import { useId } from "react";
import { Icon } from "../ui/index.js";
import { useChartLabels, type ChartLabels } from "./labels.js";
import { TREND_BOX, TrendPath } from "./trend-path.js";
import styles from "./Figure.module.css";

export interface FigureProps {
  /** What the figure counts; it names the figure. */
  readonly label: string;
  /** The value, already formatted, so that no digit is lost. */
  readonly value: string;
  /** How it moved, already formatted. */
  readonly change?: string;
  /** What the change is against. */
  readonly comparedTo?: string;
  /** Whether the change is good or bad news. Only the product knows: without it the change is not judged. */
  readonly tone?: "good" | "bad";
  /** Values evenly apart, oldest first, drawn as a small line to see only; a null breaks it. */
  readonly trend?: readonly (number | null)[];
  readonly labels?: Partial<ChartLabels> | undefined;
}

/** A tick for good news, a warning triangle for bad. */
const TONE_ICONS = { good: "M3 8.5l3.5 3.5L13 4.5", bad: "M8 2.5l6 11H2zM8 7v2.5M8 11.5v.5" } as const;
const TONE_LABELS = { good: "better", bad: "worse" } as const;

/** One value with its name and, if given, how it changed and the shape of how it got there. */
export function Figure({ label, value, change, comparedTo, tone, trend, labels }: Readonly<FigureProps>) {
  const path = trend && TrendPath.of(trend);
  const nameId = useId();
  const texts = useChartLabels(labels);
  return (
    <figure className={styles.figure} aria-labelledby={nameId}>
      <figcaption id={nameId} className={styles.label}>
        {label}
      </figcaption>
      <p className={styles.value}>{value}</p>
      {change === undefined && comparedTo === undefined ? null : (
        <p className={styles.change}>
          {change === undefined ? null : (
            <strong className={styles.delta} data-tone={tone}>
              {tone === undefined ? null : (
                <>
                  <Icon path={TONE_ICONS[tone]} />
                  <span className="nt-sr-only">{`${texts[TONE_LABELS[tone]]}: `}</span>
                </>
              )}
              {change}
            </strong>
          )}
          {change === undefined || comparedTo === undefined ? null : " "}
          {comparedTo}
        </p>
      )}
      {path ? (
        <svg
          className={styles.trend}
          data-trend="true"
          viewBox={`0 0 ${TREND_BOX.width} ${TREND_BOX.height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <path d={path.line} />
          <path className={styles.end} d={path.end} />
        </svg>
      ) : null}
    </figure>
  );
}
