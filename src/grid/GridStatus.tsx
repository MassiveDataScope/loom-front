import { Progress } from "../ui/index.js";
import { GRID_NOTICE_KINDS, type GridLabels, type GridNoticeKind, type GridStatusInput } from "./labels.js";
import styles from "./ResultsGrid.module.css";

const NOTICE_KINDS: ReadonlySet<string> = new Set(GRID_NOTICE_KINDS);

/** Says out loud when the rows on screen are not a complete, successful answer. */
export function GridStatus({ status, labels }: { status: GridStatusInput; labels: GridLabels }) {
  if (status.kind === "running") return <Progress label={labels.running} />;
  if (!NOTICE_KINDS.has(status.kind)) return null;
  const text = labels[status.kind as GridNoticeKind];
  return (
    <div role="status" data-kind={status.kind} className={styles.notice}>
      <strong>{text}</strong>
      {status.message ? <span> — {status.message}</span> : null}
    </div>
  );
}
