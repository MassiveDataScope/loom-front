import type { RecordBatch, Schema } from "apache-arrow";

export const QUERY_STATES = ["running", "completed", "failed", "cancelled"] as const;
export type QueryState = (typeof QUERY_STATES)[number];

/**
 * What any product's server says about a finished query: its state, how many rows, whether a limit cut it, and
 * its error. A product's transport may return a wider status (sizes, snapshots): the controller decides on these
 * fields and hands the whole status on in its `completed` state.
 */
export interface QueryStatus {
  readonly state: QueryState;
  readonly rows: number;
  readonly isTruncated: boolean;
  readonly error?: { readonly code: string; readonly message: string } | null;
}

export interface TransportCallOptions {
  readonly signal: AbortSignal;
}

export interface QueryStartOptions extends TransportCallOptions {
  readonly maxRows?: number;
}

export interface StartedQuery {
  /** Null when the server id is not readable (for instance, a proxy hides the header). */
  readonly queryId: string | null;
  readonly schema: Schema;
  /**
   * Already decoded batches: the controller never decodes Arrow. Must reject when the signal aborts. A broken
   * stream should reject with an `ApiError` carrying its code, as `ArrowStreamReader`'s errors do; any other
   * error is reported as `stream_error`.
   */
  readonly batches: AsyncIterable<RecordBatch>;
}

/**
 * The port a consumer implements over its own routes (for example with `LoomClient` and
 * `ArrowStreamReader`): it knows the routes and decodes the response.
 *
 * - `start` resolves once the schema is known; it rejects with `ApiError` on an HTTP failure, and when the
 *   signal aborts.
 * - `status` is asked after a clean end of stream: a stream is not a success until the server confirms it.
 * - `cancel` is best effort for its caller, which ignores its failures; the transport still rejects when the
 *   server refuses it, rather than swallowing the refusal.
 */
export interface ArrowQueryTransport<TStatus extends QueryStatus = QueryStatus> {
  start(sql: string, options: QueryStartOptions): Promise<StartedQuery>;
  status(queryId: string, options: TransportCallOptions): Promise<TStatus>;
  cancel(queryId: string): Promise<void>;
}
