import { hashKey, QueryClient, QueryObserver, type Query, type QueryKey } from "@tanstack/react-query";
import { ApiError } from "../core/index.js";
import { Listeners } from "../core/listeners.js";
import type { Session } from "../session/index.js";
import { Flights } from "./flights.js";
import type { Read } from "./read.js";

export interface QueryStoreOptions {
  /** When it ends, or another person takes over, everything read is forgotten. */
  readonly session?: Pick<Session, "signal" | "subscribe">;
  /** For how long an answer is not asked for again: 30 s unless given, and unless the read says otherwise. */
  readonly freshForMs?: number;
}

const DEFAULT_FRESH_MS = 30_000;
/** For how long what nobody watches is kept. */
const KEPT_MS = 5 * 60_000;

/**
 * What has been read from the server, and the requests under way. Nothing is retried, nor asked for on focus or on
 * reconnecting. While the session is closed nothing is asked for or kept.
 */
export class QueryStore {
  /** The TanStack Query client, for what this class does not offer. */
  readonly client: QueryClient;
  private readonly freshForMs: number;
  private readonly flights: Flights;
  private readonly listeners = new Listeners();
  /** The last answer of the server for each query, which `put` does not change. */
  private readonly served = new WeakMap<Query, unknown>();
  /** What `put` wrote and the server has not answered since: always stale. */
  private readonly putByHand = new WeakSet<Query>();
  private readonly justRefreshed = new Set<Query>();
  private sessionSignal: AbortSignal | undefined;
  private unfollow: (() => void) | undefined;
  private isDisposed = false;
  private currentGeneration = 0;

  constructor({ session, freshForMs = DEFAULT_FRESH_MS }: QueryStoreOptions = {}) {
    this.freshForMs = freshForMs;
    this.client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, networkMode: "always" },
        mutations: { retry: false, networkMode: "always" },
      },
    });
    const cache = this.client.getQueryCache();
    this.flights = new Flights(cache);
    cache.subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "success" || event.action.manual) return;
      this.served.set(event.query, event.query.state.data);
      this.putByHand.delete(event.query);
    });
    this.subscribe = this.subscribe.bind(this);
    this.close = this.close.bind(this);
    if (!session) return;
    this.watch(session.signal);
    this.unfollow = session.subscribe(() => this.follow(session.signal));
  }

  /**
   * Reads again what is being watched or waited for, and marks the rest to be read when it is next wanted. What is
   * shown stays meanwhile. Calls in the same turn ask once for each key.
   *
   * @param prefixes - The keys that start like one of these; every key when none is given.
   */
  refresh(...prefixes: readonly QueryKey[]): void {
    const cache = this.client.getQueryCache();
    const matched = prefixes.length > 0 ? prefixes.flatMap((queryKey) => cache.findAll({ queryKey })) : cache.getAll();
    const queries = [...new Set(matched)].filter((query) => !this.justRefreshed.has(query));
    const wanted = queries.filter((query) => query.getObserversCount() > 0 || query.state.fetchStatus === "fetching");
    // All given up before any is asked for again: a composed read must not be answered with an old part.
    for (const query of queries) {
      this.justRefreshed.add(query);
      this.flights.cancel(query);
      query.invalidate();
    }
    for (const query of wanted) void query.fetch().catch(() => undefined);
    queueMicrotask(() => this.justRefreshed.clear());
  }

  /**
   * Keeps an answer already known: it is shown at once, and still read from the server when it is next wanted. A
   * request under way is given up, as its answer is older, and asked again if somebody is waiting for it.
   */
  put<Value>(read: Read<Value>, value: Value): void {
    if (this.isClosed) return;
    const pending = this.queryOf(read.key);
    const isGivenUp = pending?.state.fetchStatus === "fetching";
    if (isGivenUp) this.flights.cancel(pending);
    this.client.setQueryData(read.key, value);
    const query = this.queryOf(read.key);
    if (!query) return;
    // Kept apart from the query's own mark of staleness, which a cancelled request undoes.
    this.putByHand.add(query);
    if (!isGivenUp) return;
    // So that a component drawn and not yet watching asks on mounting.
    query.invalidate();
    if (query.getObserversCount() > 0 || this.flights.isAwaited(query.queryHash)) {
      void query.fetch().catch(() => undefined);
    }
  }

  /** @returns The last answer of the server, without asking for one. */
  peek<Value>(read: Read<Value>): Value | undefined {
    if (this.isClosed) return undefined;
    const query = this.queryOf(read.key);
    return query && (this.served.get(query) as Value | undefined);
  }

  /** Lets go of the session, cancels what is under way and forgets everything. The store is closed from then on. */
  dispose(): void {
    this.isDisposed = true;
    this.unfollow?.();
    this.sessionSignal?.removeEventListener("abort", this.close);
    this.close();
  }

  /** @internal Grows each time everything is forgotten, or can be asked for again. */
  get generation(): number {
    return this.currentGeneration;
  }

  /** @internal */
  get isClosed(): boolean {
    return this.isDisposed || (this.sessionSignal?.aborted ?? false);
  }

  /** @internal Called each time `generation` grows. */
  subscribe(listener: () => void): () => void {
    return this.listeners.add(listener);
  }

  /**
   * @internal Asks for a read, if it has to be, on behalf of a component that is being drawn.
   *
   * @returns What the component watches, or `null` while the store is closed.
   */
  arrive<Value>(read: Read<Value>): QueryObserver<Value, ApiError> | null {
    if (this.isClosed) return null;
    const options = this.optionsOf(read);
    void this.client.query<Value, ApiError>(options).catch(() => undefined);
    return new QueryObserver<Value, ApiError>(this.client, {
      ...options,
      // Arriving has asked for it: subscribing asks only for what was refreshed in between, and has not failed since.
      refetchOnMount: (query) => query.state.isInvalidated && query.state.error === null,
      retryOnMount: false,
    });
  }

  /** @internal */
  retry(key: QueryKey): void {
    void this.queryOf(key)
      ?.fetch(undefined, { cancelRefetch: false })
      .catch(() => undefined);
  }

  private queryOf(key: QueryKey): Query | undefined {
    return this.client.getQueryCache().get(hashKey(key));
  }

  private optionsOf<Value>(read: Read<Value>) {
    const freshForMs = read.freshForMs ?? this.freshForMs;
    return {
      queryKey: read.key,
      queryFn: () => this.answerOf(read),
      staleTime: (query: unknown) => (this.putByHand.has(query as Query) ? 0 : freshForMs),
      gcTime: Math.max(freshForMs, KEPT_MS),
    };
  }

  private answerOf<Value>(read: Read<Value>): Promise<Value> {
    return this.flights.run(hashKey(read.key), async (signal) => {
      if (this.isClosed) throw ApiError.fromSessionEnd();
      const load = <Part>(part: Read<Part>) =>
        this.flights.join(hashKey(part.key), signal, () => this.client.query<Part>(this.optionsOf(part)));
      try {
        return await read.load({ signal, load });
      } catch (error) {
        throw ApiError.from(error, "request_failed");
      }
    });
  }

  private watch(signal: AbortSignal): void {
    this.sessionSignal = signal;
    signal.addEventListener("abort", this.close, { once: true });
  }

  /** A session has another signal only after ending, so renewing changes nothing here. */
  private follow(signal: AbortSignal): void {
    if (signal === this.sessionSignal || signal.aborted) return;
    this.watch(signal);
    this.startOver();
  }

  private close(): void {
    this.flights.abortAll();
    this.client.clear();
    this.startOver();
  }

  private startOver(): void {
    this.currentGeneration++;
    this.listeners.tell();
  }
}
