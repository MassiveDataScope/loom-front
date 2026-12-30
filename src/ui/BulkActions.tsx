import { useLayoutEffect, useRef, type ReactNode } from "react";
import { DEFAULT_BULK_ACTIONS_LABELS, type BulkActionsLabels } from "./bulk-actions-labels.js";
import styles from "./BulkActions.module.css";
import { Button } from "./Button.js";

export interface BulkActionsProps {
  /** How many are checked. With 0 the bar stays, its actions hidden in place. */
  readonly count: number;
  readonly labels?: Partial<BulkActionsLabels> | undefined;
  /** The actions on what is checked. */
  readonly children: ReactNode;
  /** Unchecks everything. */
  onClear(): void;
}

/**
 * The bar above a table with checkboxes. It is there with nothing checked too: checking the first row then moves no
 * row under the pointer, and the region that announces the count already exists when it changes.
 */
export function BulkActions({ count, labels: labelOverrides, children, onClear }: BulkActionsProps) {
  const labels = { ...DEFAULT_BULK_ACTIONS_LABELS, ...labelOverrides };
  const groupRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  // The browser drops the focus of what turns inert a moment later: take it first.
  useLayoutEffect(() => {
    if (count === 0 && actionsRef.current?.contains(document.activeElement)) groupRef.current?.focus();
  }, [count]);

  return (
    <div
      ref={groupRef}
      role="group"
      aria-label={labels.group}
      tabIndex={-1}
      data-active={count > 0 || undefined}
      className={styles.bar}
    >
      <span role="status" className={styles.count}>
        {labels.count(count)}
      </span>
      <div ref={actionsRef} inert={count === 0} className={styles.actions}>
        {children}
        <Button variant="quiet" onClick={onClear}>
          {labels.clear}
        </Button>
      </div>
    </div>
  );
}
