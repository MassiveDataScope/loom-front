import type { RecordBatch, Schema } from "apache-arrow";

export interface QueryStatus {
  readonly state: "running" | "completed" | "failed" | "cancelled";
  readonly rows: number;
  readonly bytes: number;
  readonly truncated: boolean;
  readonly snapshots: Readonly<Record<string, number>>;
  readonly error?: { readonly code: string; readonly message: string } | null;
}

export interface QueryStartOptions {
  readonly maxRows?: number;
  readonly signal: AbortSignal;
}

export interface StartedQuery {
  /** Null when the server id is not readable (for instance, a proxy hides the header). */
  readonly queryId: string | null;
  readonly schema: Schema;
  /** Already decoded batches: the controller never decodes Arrow. Must reject when the signal aborts. */
  readonly batches: AsyncIterable<RecordBatch>;
}

/**
 * The port a consumer implements over its own routes (for example with `LoomClient` and
 * `ArrowStreamReader`): it knows the routes and decodes the response.
 *
 * - `start` resolves once the schema is known; it rejects with `ApiError` on an HTTP failure.
 * - `status` is asked after a clean end of stream: a stream is not a success until the server confirms it.
 * - `cancel` is best effort; its failures are ignored.
 */
export interface ArrowQueryTransport {
  start(sql: string, options: QueryStartOptions): Promise<StartedQuery>;
  status(queryId: string, signal: AbortSignal): Promise<QueryStatus>;
  cancel(queryId: string): Promise<void>;
}
