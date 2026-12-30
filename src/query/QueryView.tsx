import type { ReactNode } from "react";
import type { ApiError } from "../core/index.js";
import { EmptyState, ErrorNotice, Progress } from "../ui/index.js";
import { DEFAULT_QUERY_LABELS, type QueryLabels } from "./query-labels.js";
import type { ReadResult } from "./use-read.js";

export interface QueryViewProps<Value> {
  /** What `useRead` gave. */
  readonly query: ReadResult<Value>;
  readonly children: (value: Value) => ReactNode;
  /** Shown for a 404 instead of the default words. */
  readonly notFound?: ReactNode;
  readonly labels?: Partial<QueryLabels> | undefined;
}

const NOT_FOUND = 404;
const NO_RESPONSE = 0;
const FIRST_SERVER_ERROR = 500;

/** Draws a read: progress, its content, or what failed, with a retry only where trying again may help. */
export function QueryView<Value>({ query, children, notFound, labels: labelOverrides }: QueryViewProps<Value>) {
  const { state, retry } = query;
  const labels = { ...DEFAULT_QUERY_LABELS, ...labelOverrides };
  // Any server error too: this is a read a person asks to repeat, so repeating it does no harm.
  const retryOf = (error: ApiError) =>
    error.isRetryable || error.status === NO_RESPONSE || error.status >= FIRST_SERVER_ERROR ? retry : undefined;

  if (state.status === "loading") return <Progress label={labels.loading} />;
  if (state.status === "failed") {
    const { error } = state;
    if (error.status === NOT_FOUND) return notFound ?? <EmptyState title={labels.notFound} />;
    return <ErrorNotice error={error} onRetry={retryOf(error)} retryLabel={labels.retry} />;
  }
  const { refreshError } = state;
  return (
    <>
      {refreshError ? (
        <ErrorNotice
          title={labels.refreshFailed}
          error={refreshError}
          onRetry={retryOf(refreshError)}
          retryLabel={labels.retry}
        />
      ) : null}
      {children(state.value)}
    </>
  );
}
