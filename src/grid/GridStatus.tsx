import { Progress } from "../ui/index.js";
import type { GridLabels } from "./labels.js";
import type { ShownStatus } from "./shown-status.js";
import styles from "./ResultsGrid.module.css";

export interface GridStatusProps {
  readonly status: ShownStatus;
  readonly labels: GridLabels;
}

/** Says out loud when the rows on screen are not a complete, successful answer. */
export function GridStatus({ status, labels }: GridStatusProps) {
  if (status.isRunning) return <Progress label={labels.running} />;
  const text = status.noticeText(labels);
  if (text === null) return null;
  return (
    <div role="status" data-kind={status.kind} className={styles.notice}>
      <strong>{text}</strong>
      {status.message ? <span> — {status.message}</span> : null}
    </div>
  );
}
