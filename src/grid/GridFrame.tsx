import type { ReactNode } from "react";
import { CopyNotice, type CopyNoticeProps } from "./CopyNotice.js";
import { GridStatus } from "./GridStatus.js";
import type { GridLabels } from "./labels.js";
import type { ShownStatus } from "./shown-status.js";
import styles from "./ResultsGrid.module.css";

export interface GridFrameProps {
  readonly isFramed: boolean;
  readonly status: ShownStatus;
  readonly copyOutcome: CopyNoticeProps["outcome"];
  readonly labels: GridLabels;
  readonly children: ReactNode;
}

/** The grid's box, with the status above whatever it shows and what came of a copy over its foot. */
export function GridFrame({ isFramed, status, copyOutcome, labels, children }: Readonly<GridFrameProps>) {
  return (
    <div className={styles.wrapper} data-framed={isFramed ? undefined : "false"}>
      <GridStatus status={status} labels={labels} />
      {children}
      <CopyNotice outcome={copyOutcome} labels={labels} />
    </div>
  );
}
