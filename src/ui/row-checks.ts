import { useCallback, useLayoutEffect, useRef } from "react";
import type { RowSet } from "./row-set.js";
import { DEFAULT_TABLE_CHECKS_LABELS, type TableChecks, type TableChecksLabels } from "./table-types.js";

/** Which of the rows a table shows are checked, and what checking them hands to the host. */
export class RowChecks<Row> {
  private readonly checkableKeys: readonly string[];

  constructor(
    private readonly checks: TableChecks<Row>,
    private readonly rows: RowSet<Row>,
  ) {
    this.checkableKeys = rows.keysWhere((row) => !this.isDisabled(row));
  }

  get labels(): TableChecksLabels {
    return { ...DEFAULT_TABLE_CHECKS_LABELS, ...this.checks.labels };
  }

  get hasCheckable(): boolean {
    return this.checkableKeys.length > 0;
  }

  get isAllChecked(): boolean {
    return this.hasCheckable && this.checkableKeys.every((key) => this.checks.keys.has(key));
  }

  get isPartlyChecked(): boolean {
    return !this.isAllChecked && this.checkableKeys.some((key) => this.checks.keys.has(key));
  }

  /** What one row draws of its checkbox: primitives only, so that an unchanged row is not redrawn. */
  stateOf(row: Row, key: string) {
    return {
      isChecked: this.checks.keys.has(key),
      isCheckDisabled: this.isDisabled(row),
      checkLabel: this.checks.rowLabel(row),
    };
  }

  /** Nothing for a row that is not here or cannot be checked. */
  toggle(key: string): void {
    const row = this.rows.find(key);
    if (row === undefined || this.isDisabled(row)) return;
    const keys = new Set(this.checks.keys);
    if (!keys.delete(key)) keys.add(key);
    this.checks.onChange(keys);
  }

  /** Checks every row of the page that can be, or unchecks them when they all were. */
  toggleAll(): void {
    const keys = new Set(this.checks.keys);
    const isUnchecking = this.isAllChecked;
    for (const key of this.checkableKeys) {
      if (isUnchecking) keys.delete(key);
      else keys.add(key);
    }
    this.checks.onChange(keys);
  }

  private isDisabled(row: Row): boolean {
    return this.checks.isDisabled?.(row) ?? false;
  }
}

/**
 * The checks of this draw, and one function to toggle a row that stays the same between draws.
 *
 * @returns No `checks` without `tableChecks`.
 */
export function useRowChecks<Row>(tableChecks: TableChecks<Row> | undefined, rows: RowSet<Row>) {
  const checks = tableChecks && new RowChecks(tableChecks, rows);
  const latest = useRef(checks);
  useLayoutEffect(() => {
    latest.current = checks;
  });
  const toggle = useCallback((key: string) => latest.current?.toggle(key), []);
  return { checks, toggle };
}
