export interface BulkActionsLabels {
  /** The accessible name of the bar. */
  readonly group: string;
  /** How many are selected, 0 included. */
  readonly count: (count: number) => string;
  /** The button that unchecks everything. */
  readonly clear: string;
}

export const DEFAULT_BULK_ACTIONS_LABELS: BulkActionsLabels = {
  group: "Selected rows",
  count: (count) => `${count} selected`,
  clear: "Clear selection",
};
