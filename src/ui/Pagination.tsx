import type { ReactNode } from "react";
import type { Destination } from "./destination.js";
import { NavigationControl } from "./NavigationControl.js";
import {
  DEFAULT_CURSOR_PAGINATION_LABELS,
  DEFAULT_PAGINATION_LABELS,
  type CursorPaginationLabels,
  type PaginationLabels,
} from "./pagination-labels.js";
import styles from "./Pagination.module.css";

interface PageStep<Key> {
  readonly text: string;
  readonly to: Key;
  readonly isDisabled: boolean;
}

interface PageNavProps<Key> {
  readonly label: string;
  readonly destination: Destination<Key>;
  /** Where each control leads; none when everything is on one page. */
  readonly steps: readonly PageStep<Key>[];
  readonly children?: ReactNode;
}

function PageNav<Key>({ label, destination, steps, children }: PageNavProps<Key>) {
  return (
    <nav aria-label={label} className={styles.pages}>
      {children}
      {steps.map(({ text, to, isDisabled }) => (
        <NavigationControl key={text} to={to} destination={destination} isDisabled={isDisabled} className={styles.step}>
          {text}
        </NavigationControl>
      ))}
    </nav>
  );
}

export type PaginationProps = Destination<number> & {
  /** The page shown, counted from 1. */
  readonly page: number;
  readonly limit: number;
  readonly totalCount: number;
  readonly hasNext: boolean;
  /** Accessible name of the navigation. */
  readonly label: string;
  readonly labels?: Partial<PaginationLabels> | undefined;
};

/** Numbered pages: which rows are shown, and the way to the pages beside. */
export function Pagination(props: PaginationProps) {
  const { page, limit, totalCount, hasNext, labels: labelOverrides } = props;
  const labels = { ...DEFAULT_PAGINATION_LABELS, ...labelOverrides };
  if (totalCount === 0) return null;
  const lastPage = Math.ceil(totalCount / limit);
  const isPastEnd = page > lastPage;
  const steps = [
    { text: labels.previous, to: Math.min(page - 1, lastPage), isDisabled: page <= 1 },
    { text: labels.next, to: page + 1, isDisabled: !hasNext || isPastEnd },
  ];
  return (
    <PageNav label={props.label} destination={props} steps={page > 1 || hasNext ? steps : []}>
      {isPastEnd ? null : (
        <span className={styles.range}>
          {labels.range((page - 1) * limit + 1, Math.min(page * limit, totalCount), totalCount)}
        </span>
      )}
    </PageNav>
  );
}

export type CursorPaginationProps<Cursor> = Destination<Cursor | null> & {
  readonly isFirstPage: boolean;
  /** What asks for the page after this one; `null` on the last. */
  readonly nextCursor: Cursor | null;
  /** Accessible name of the navigation. */
  readonly label: string;
  readonly labels?: Partial<CursorPaginationLabels> | undefined;
};

/** Pages by cursor: back to the first one, or on to the next. */
export function CursorPagination<Cursor>(props: CursorPaginationProps<Cursor>) {
  const { isFirstPage, nextCursor, labels: labelOverrides } = props;
  const labels = { ...DEFAULT_CURSOR_PAGINATION_LABELS, ...labelOverrides };
  if (isFirstPage && nextCursor === null) return null;
  const steps = [
    { text: labels.first, to: null, isDisabled: isFirstPage },
    { text: labels.next, to: nextCursor, isDisabled: nextCursor === null },
  ];
  return <PageNav label={props.label} destination={props} steps={steps} />;
}
