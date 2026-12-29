/** The words of a `QueryView`; the host passes them translated. */
export interface QueryLabels {
  readonly loading: string;
  readonly retry: string;
  readonly notFound: string;
  /** Said above what was read before, when reading it again failed. */
  readonly refreshFailed: string;
}

export const DEFAULT_QUERY_LABELS: QueryLabels = {
  loading: "Loading",
  retry: "Retry",
  notFound: "Not found",
  refreshFailed: "Could not refresh",
};
