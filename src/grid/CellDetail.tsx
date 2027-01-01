import { useEffect, useRef } from "react";
import type { DataColumn } from "../data/index.js";
import { titleOf } from "../data/tabular-source.js";
import { Button } from "../ui/index.js";
import type { GridLabels } from "./labels.js";
import styles from "./ResultsGrid.module.css";
import type { GridCommands } from "./use-grid-commands.js";
import type { GridPlace } from "./use-grid-place.js";

export interface CellDetailProps {
  readonly fields: readonly DataColumn[];
  /** The opened cell. */
  readonly detail: NonNullable<GridPlace["detail"]>;
  readonly labels: GridLabels;
  readonly commands: GridCommands;
}

/** Non-modal view of the exact, unshortened value of one cell. */
export function CellDetail({ fields, detail, labels, commands }: Readonly<CellDetailProps>) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => closeRef.current?.focus(), []);

  return (
    <div
      role="dialog"
      aria-label={labels.cellValue}
      className={styles.detail}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        commands.closeDetail();
      }}
    >
      <div className={styles.detailHeader}>
        <code>{titleOf(fields[detail.column])}</code>
        <span className={styles.detailActions}>
          <Button onClick={() => commands.copy(detail.text)}>{labels.copy}</Button>
          <Button ref={closeRef} onClick={commands.closeDetail}>
            {labels.close}
          </Button>
        </span>
      </div>
      <pre className={styles.detailValue}>{detail.text}</pre>
    </div>
  );
}
