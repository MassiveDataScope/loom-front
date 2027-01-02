import type { GridLabels } from "./labels.js";
import styles from "./ResultsGrid.module.css";
import type { GridCommands } from "./use-grid-commands.js";

export interface CopyNoticeProps {
  readonly outcome: GridCommands["copyOutcome"];
  readonly labels: GridLabels;
}

/** Says, to the eye and to a screen reader, whether the last copy could be made. */
export function CopyNotice({ outcome, labels }: Readonly<CopyNoticeProps>) {
  const said = { copied: labels.copied, failed: labels.copyFailed };
  // Always there: a live region added together with its words is not announced.
  return (
    <p aria-live="polite" className={styles.copyNotice}>
      {outcome && said[outcome]}
    </p>
  );
}
