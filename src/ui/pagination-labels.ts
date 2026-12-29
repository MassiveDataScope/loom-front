export interface PaginationLabels {
  readonly previous: string;
  readonly next: string;
  /** Which rows are shown, with the numbers formatted as the host reads them. */
  readonly range: (first: number, last: number, total: number) => string;
}

export const DEFAULT_PAGINATION_LABELS: PaginationLabels = {
  previous: "Previous",
  next: "Next",
  range: (first, last, total) => `${first}–${last} of ${total}`,
};

export interface CursorPaginationLabels {
  /** Back to the first page. */
  readonly first: string;
  readonly next: string;
}

export const DEFAULT_CURSOR_PAGINATION_LABELS: CursorPaginationLabels = {
  first: "First page",
  next: "Next",
};
