export interface FilterTagsLabels {
  /** The accessible name of the control that removes a tag. */
  readonly remove: (name: string) => string;
  /** Shown on a tag that filters nothing. */
  readonly idle: string;
}

export const DEFAULT_FILTER_TAGS_LABELS: FilterTagsLabels = {
  remove: (name) => `Remove ${name}`,
  idle: "Not filtering",
};
