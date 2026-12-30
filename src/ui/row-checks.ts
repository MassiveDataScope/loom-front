import type { RowSet } from "./row-set.js";
import { DEFAULT_TABLE_CHECKED_LABELS, type TableCheckedLabels } from "./table-checked-labels.js";
import type { TableChecked } from "./table-types.js";

/** Which of the rows a table shows are checked, and what checking them hands to the host. */
export class RowChecks<Row> {
  private readonly checkable: readonly string[];

  constructor(
    private readonly checked: TableChecked<Row>,
    private readonly rows: RowSet<Row>,
  ) {
    this.checkable = rows.keysWhere((row) => !this.isDisabled(row));
  }

  get labels(): TableCheckedLabels {
    return { ...DEFAULT_TABLE_CHECKED_LABELS, ...this.checked.labels };
  }

  get hasCheckable(): boolean {
    return this.checkable.length > 0;
  }

  get isAllChecked(): boolean {
    return this.hasCheckable && this.checkable.every((key) => this.checked.keys.has(key));
  }

  get isPartlyChecked(): boolean {
    return !this.isAllChecked && this.checkable.some((key) => this.checked.keys.has(key));
  }

  /** What one row draws of its checkbox: primitives only, so that an unchanged row is not redrawn. */
  stateOf(row: Row, key: string) {
    return {
      isChecked: this.checked.keys.has(key),
      isCheckDisabled: this.isDisabled(row),
      checkName: this.checked.rowLabel(row),
    };
  }

  /** Nothing for a row that is not here or cannot be checked. */
  toggle(key: string): void {
    const row = this.rows.find(key);
    if (row === undefined || this.isDisabled(row)) return;
    const keys = new Set(this.checked.keys);
    if (!keys.delete(key)) keys.add(key);
    this.checked.onChange(keys);
  }

  /** Checks every row of the page that can be, or unchecks them when they all were. */
  toggleAll(): void {
    const keys = new Set(this.checked.keys);
    const wasAll = this.isAllChecked;
    for (const key of this.checkable) {
      if (wasAll) keys.delete(key);
      else keys.add(key);
    }
    this.checked.onChange(keys);
  }

  private isDisabled(row: Row): boolean {
    return this.checked.isDisabled?.(row) ?? false;
  }
}
