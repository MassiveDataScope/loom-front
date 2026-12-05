import { Progress } from "../ui/index.js";
import { GRID_NOTICE_KINDS, NOTICE_LABELS, type GridLabels, type GridNoticeKind, type GridStatusInput } from "./labels.js";
import styles from "./ResultsGrid.module.css";

const NOTICE_KINDS: ReadonlySet<string> = new Set(GRID_NOTICE_KINDS);

function isNotice(kind: string): kind is GridNoticeKind {
  return NOTICE_KINDS.has(kind);
}

/** Says out loud when the rows on screen are not a complete, successful answer. */
export function GridStatus({ status, labels }: { status: GridStatusInput; labels: GridLabels }) {
  if (status.kind === "running") return <Progress label={labels.running} />;
  if (!isNotice(status.kind)) return null;
  const text = labels[NOTICE_LABELS[status.kind]];
  return (
    <div role="status" data-kind={status.kind} className={styles.notice}>
      <strong>{text}</strong>
      {status.message ? <span> — {status.message}</span> : null}
    </div>
  );
}
