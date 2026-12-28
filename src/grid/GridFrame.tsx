import type { ReactNode } from "react";
import { GridStatus } from "./GridStatus.js";
import type { GridLabels } from "./labels.js";
import type { ShownStatus } from "./shown-status.js";
import styles from "./ResultsGrid.module.css";

export interface GridFrameProps {
  readonly isFramed: boolean;
  readonly status: ShownStatus;
  readonly labels: GridLabels;
  readonly children: ReactNode;
}

/** The grid's box, with the status above whatever it shows. */
export function GridFrame({ isFramed, status, labels, children }: Readonly<GridFrameProps>) {
  return (
    <div className={styles.wrapper} data-framed={isFramed ? undefined : "false"}>
      <GridStatus status={status} labels={labels} />
      {children}
    </div>
  );
}
