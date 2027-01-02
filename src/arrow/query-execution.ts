import type { ApiError } from "../core/index.js";

// No import of `apache-arrow` here, direct or through another file: `react` and `grid` publish these types, and a
// consumer without it has to compile them.

export type QueryState = "running" | "completed" | "failed" | "cancelled";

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

/** A query's lifecycle. `completed` carries the server's whole status, as wide as the product's transport returns it. */
export type QueryExecution<TStatus extends QueryStatus = QueryStatus> =
  | { readonly kind: "idle" }
  | { readonly kind: "starting"; readonly generation: number }
  | { readonly kind: "streaming"; readonly generation: number; readonly queryId: string }
  | { readonly kind: "cancelling"; readonly generation: number; readonly queryId?: string }
  | {
      readonly kind: "completed";
      readonly generation: number;
      readonly queryId: string;
      readonly status: TStatus;
    }
  | { readonly kind: "failed"; readonly generation: number; readonly queryId?: string; readonly error: ApiError }
  | { readonly kind: "cancelled"; readonly generation: number; readonly queryId?: string };

export interface RunOptions {
  readonly maxRows?: number;
}

export interface QueryController<TStatus extends QueryStatus = QueryStatus> {
  /** Returns the generation of the run just started, so a consumer can tell its own answer apart from a later one. */
  run(sql: string, options?: RunOptions): number;
  cancel(): void;
  /** Stops everything without notifying. The sink is closed, never disposed: its creator owns it. */
  destroy(): void;
  subscribe(listener: () => void): () => void;
  /** Same reference until the state changes. */
  getState(): QueryExecution<TStatus>;
}
