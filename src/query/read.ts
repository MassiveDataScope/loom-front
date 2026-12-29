import type { ApiError } from "../core/index.js";

export interface ReadContext {
  /** Aborts once nobody waits for the answer: hand it to what asks the server. */
  readonly signal: AbortSignal;
  /** Another read, through the cache: asked for only if it has to be, and shared with whoever else waits. */
  readonly load: <Value>(read: Read<Value>) => Promise<Value>;
}

/** Something to read from the server. */
export interface Read<Value> {
  /** What tells this read from any other, made of the data of the request. */
  readonly key: readonly unknown[];
  /** @returns The answer, never `undefined`. */
  readonly load: (context: ReadContext) => Promise<Value>;
  /** For how long an answer is not asked for again; the store's unless given. */
  readonly freshForMs?: number;
}

/** What is known of a read. */
export type ReadState<Value> =
  | { readonly status: "loading" }
  | {
      readonly status: "ready";
      readonly value: Value;
      readonly isRefreshing: boolean;
      /** Whether `value` answers an earlier key, shown while the current one has no answer. */
      readonly isPrevious: boolean;
      /** Why the last refresh failed; `value` is what was known before it. */
      readonly refreshError?: ApiError;
    }
  | { readonly status: "failed"; readonly error: ApiError };
