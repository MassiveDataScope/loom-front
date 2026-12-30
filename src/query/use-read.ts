import { hashKey, type QueryState } from "@tanstack/react-query";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { ApiError } from "../core/index.js";
import { useQueryStore } from "./query-context.js";
import type { QueryStore } from "./query-store.js";
import type { Read, ReadState } from "./read.js";

export interface ReadOptions {
  /**
   * While a new key has no answer, the last one shown stays, marked with `isPrevious`. Only for the same list with
   * another page, order or filter: between two records it would show the data of one as the other's.
   */
  readonly keepsPrevious?: boolean;
}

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
    return { status: "ready", value: query.data, isPrevious: false, isRefreshing, refreshError };
  }
  return query?.status === "error" ? { status: "failed", error: query.error as ApiError } : { status: "loading" };
}

/** Where an answer comes from: another store, or another generation of it, may be another person's. */
class Origin {
  constructor(
    private readonly store: QueryStore,
    private readonly generation: number,
  ) {}

  isSame(other: Origin): boolean {
    return this.store === other.store && this.generation === other.generation;
  }
}

interface Answer<Value> {
  readonly origin: Origin;
  readonly value: Value;
}

/**
 * The last answer this component showed as the one of its key. Forgotten in the same draw that sees another origin,
 * so nothing of an earlier session is shown; without an origin, nothing is held.
 */
function useLastShown<Value>(state: ReadState<Value>, origin: Origin | undefined): Answer<Value> | undefined {
  const [held, setHeld] = useState<Answer<Value>>();
  const ofOrigin = held && origin && held.origin.isSame(origin) ? held : undefined;
  // `Object.is`: a `NaN` answer would otherwise be held again on every draw.
  const isKnown = state.status !== "ready" || (ofOrigin && Object.is(state.value, ofOrigin.value));
  const next = !origin || isKnown ? ofOrigin : { origin, value: state.value };
  if (next !== held) setHeld(next);
  return next;
}

/** Stands the last answer shown in while the current key loads, unless `origin` is left out. */
function usePreviousAnswer<Value>(state: ReadState<Value>, origin: Origin | undefined): ReadState<Value> {
  const last = useLastShown(state, origin);
  if (state.status !== "loading" || !last) return state;
  return { status: "ready", value: last.value, isPrevious: true, isRefreshing: true };
}

/**
 * Reads from the server through the store: asked for while drawing, so that it does not wait for a view transition,
 * shared with whoever reads the same key, and cancelled once nobody waits for it. A request begun by a draw React
 * abandons before mounting is not cancelled: it finishes and is kept.
 */
export function useRead<Value>(read: Read<Value>, { keepsPrevious = false }: ReadOptions = {}): ReadResult<Value> {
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
  const state = usePreviousAnswer(readStateOf(query), keepsPrevious ? new Origin(store, generation) : undefined);
  return { state, retry: () => store.retry(read.key) };
}
