import { CancelledError, type Query, type QueryCache } from "@tanstack/react-query";
import { AbortRace } from "../core/abort-race.js";

/**
 * The requests under way, and who waits for each: the components watching a key and the composed reads asking for it.
 * One that nobody waits for is cancelled.
 */
export class Flights {
  private readonly controllers = new Map<string, AbortController>();
  private readonly composedWaiting = new Map<string, number>();

  constructor(private readonly cache: QueryCache) {
    cache.subscribe((event) => {
      if (event.type === "observerRemoved") this.cancelIfUnwantedSoon(event.query.queryHash);
    });
  }

  /** Does the work of one request under a signal of its own, and gives it up when that aborts. */
  async run<Value>(hash: string, work: (signal: AbortSignal) => Promise<Value>): Promise<Value> {
    this.controllers.get(hash)?.abort();
    const controller = new AbortController();
    this.controllers.set(hash, controller);
    try {
      return await new AbortRace(controller.signal).against(work(controller.signal));
    } finally {
      if (this.controllers.get(hash) === controller) this.controllers.delete(hash);
    }
  }

  /**
   * Waits, for a composed read, for the answer of one of its parts. A request given up for a newer one is not
   * accepted: the newer one is waited for instead.
   *
   * @param signal - The composed read's: once it aborts, the part is no longer waited for here.
   */
  async join<Value>(hash: string, signal: AbortSignal, ask: () => Promise<Value>): Promise<Value> {
    for (;;) {
      signal.throwIfAborted();
      this.count(hash, 1);
      const answer = ask();
      const flight = this.controllers.get(hash);
      try {
        const value = await new AbortRace(signal).against(answer);
        if (!flight?.signal.aborted) return value;
      } catch (error) {
        if (!(error instanceof CancelledError)) throw error;
      } finally {
        this.count(hash, -1);
        this.cancelIfUnwantedSoon(hash);
      }
    }
  }

  /** Whether a composed read is waiting for this key. */
  isAwaited(hash: string): boolean {
    return this.composedWaiting.has(hash);
  }

  cancel(query: Query): void {
    const controller = this.controllers.get(query.queryHash);
    // The query first: aborting while it still listens would be kept as a failure.
    void query.cancel({ revert: true });
    controller?.abort();
  }

  abortAll(): void {
    for (const controller of this.controllers.values()) controller.abort();
  }

  private count(hash: string, change: number): void {
    const waiting = (this.composedWaiting.get(hash) ?? 0) + change;
    if (waiting > 0) this.composedWaiting.set(hash, waiting);
    else this.composedWaiting.delete(hash);
  }

  /** In a microtask: whoever leaves may be back at once, as under StrictMode. */
  private cancelIfUnwantedSoon(hash: string): void {
    queueMicrotask(() => {
      const query = this.cache.get(hash);
      if (!query || query.getObserversCount() > 0 || this.isAwaited(hash)) return;
      if (query.state.fetchStatus === "fetching") this.cancel(query);
    });
  }
}
