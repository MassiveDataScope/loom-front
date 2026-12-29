import { hashKey, type QueryState } from "@tanstack/react-query";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { ApiError } from "../core/index.js";
import { useQueryStore } from "./query-context.js";
import type { Read, ReadState } from "./read.js";

export interface ReadResult<Value> {
  readonly state: ReadState<Value>;
  /** Asks again, once however many call it. */
  readonly retry: () => void;
}

function readStateOf<Value>(query: QueryState<Value, ApiError> | undefined): ReadState<Value> {
  if (query?.data !== undefined) {
    const isRefreshing = query.fetchStatus === "fetching";
    // The failure of the last attempt is not shown while another is under way.
    const refreshError = isRefreshing ? undefined : (query.error ?? undefined);
    return { status: "ready", value: query.data, isRefreshing, refreshError };
  }
  return query?.status === "error" ? { status: "failed", error: query.error as ApiError } : { status: "loading" };
}

/**
 * Reads from the server through the store: asked for while drawing, so that it does not wait for a view transition,
 * shared with whoever reads the same key, and cancelled once nobody waits for it. A request begun by a draw React
 * abandons before mounting is not cancelled: it finishes and is kept.
 */
export function useRead<Value>(read: Read<Value>): ReadResult<Value> {
  const store = useQueryStore();
  const getGeneration = useCallback(() => store.generation, [store]);
  const generation = useSyncExternalStore(store.subscribe, getGeneration, getGeneration);
  const hash = hashKey(read.key);
  // One watcher per key and generation; the key stands for the read, which is usually built anew on each draw.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const observer = useMemo(() => store.arrive(read), [store, generation, hash]);
  const subscribe = useCallback(
    // Told in a microtask: a request can start while another component is being drawn, and React refuses a change then.
    (listener: () => void) => observer?.subscribe(() => queueMicrotask(listener)) ?? (() => undefined),
    [observer],
  );
  const getState = useCallback(() => observer?.getCurrentQuery().state, [observer]);
  const query = useSyncExternalStore(subscribe, getState, getState);
  return { state: readStateOf(query), retry: () => store.retry(read.key) };
}
