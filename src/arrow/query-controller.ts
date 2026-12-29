import { ApiError, type ClientErrorCode } from "../core/index.js";
import { Listeners } from "../core/listeners.js";
import type { ArrowQueryTransport, QueryState, QueryStatus, StartedQuery } from "./query-transport.js";
import type { BatchSink, SinkCloseReason } from "./result-buffer.js";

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

export const QUERY_EXECUTION_KINDS = [
  "idle",
  "starting",
  "streaming",
  "cancelling",
  "completed",
  "failed",
  "cancelled",
] as const satisfies readonly QueryExecution["kind"][];
export type QueryExecutionKind = (typeof QUERY_EXECUTION_KINDS)[number];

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

export interface ArrowQueryControllerDependencies<TStatus extends QueryStatus = QueryStatus> {
  readonly transport: ArrowQueryTransport<TStatus>;
  readonly sink: BatchSink;
}

type UnfinishedState = Exclude<QueryState, "completed">;

/** The client code of a query the server did not finish, when it gave no error of its own. */
const UNFINISHED_CODES: Readonly<Record<UnfinishedState, ClientErrorCode>> = {
  running: "query_running",
  failed: "query_failed",
  cancelled: "query_cancelled",
};

/** A run's own lifecycle; private, never iterated, so a plain union. */
type RunPhase = "starting" | "streaming" | "settled";

interface Run {
  readonly generation: number;
  readonly abort: AbortController;
  queryId?: string;
  isCancelRequested: boolean;
  /** `streaming` while the sink is open for this run; `settled` once nothing is left to abort, cancel or close. */
  phase: RunPhase;
}

/** A started query whose server id is known. */
type IdentifiedQuery = StartedQuery & { readonly queryId: string };

/**
 * Runs one Arrow query at a time through an `ArrowQueryTransport` into a `BatchSink`. A new run abandons the
 * previous one (cancelled remotely) and every late continuation of an abandoned run is ignored.
 * `subscribe` and `getState` are bound, for `useSyncExternalStore`.
 *
 * Each phase (`start`, `stream`, `confirm`) ends a stopped or failed run with `finishStopped` or `fail`, which
 * return `undefined` so the phase can return them and `execute` stops there.
 */
export class ArrowQueryController<TStatus extends QueryStatus = QueryStatus> implements QueryController<TStatus> {
  private readonly transport: ArrowQueryTransport<TStatus>;
  private readonly sink: BatchSink;
  private readonly listeners = new Listeners();
  private state: QueryExecution<TStatus> = { kind: "idle" };
  private generation = 0;
  private current: Run | undefined;
  private isDestroyed = false;

  constructor({ transport, sink }: ArrowQueryControllerDependencies<TStatus>) {
    this.transport = transport;
    this.sink = sink;
    this.subscribe = this.subscribe.bind(this);
    this.getState = this.getState.bind(this);
  }

  run(sql: string, options?: RunOptions): number {
    if (this.isDestroyed) return this.generation;
    if (this.current) this.abandon(this.current);
    this.sink.reset();
    const run: Run = {
      generation: ++this.generation,
      abort: new AbortController(),
      isCancelRequested: false,
      phase: "starting",
    };
    this.current = run;
    this.setState({ kind: "starting", generation: run.generation });
    void this.execute(run, sql, options?.maxRows);
    return run.generation;
  }

  cancel(): void {
    const run = this.current;
    if (this.isDestroyed || !run || (this.state.kind !== "starting" && this.state.kind !== "streaming")) return;
    run.isCancelRequested = true;
    this.setState({ kind: "cancelling", generation: run.generation, queryId: run.queryId });
    this.cancelRemotely(run.queryId);
    run.abort.abort();
  }

  destroy(): void {
    if (this.isDestroyed) return;
    this.isDestroyed = true;
    this.listeners.clear();
    if (this.current) this.abandon(this.current);
    this.current = undefined;
  }

  subscribe(listener: () => void): () => void {
    if (this.isDestroyed) return () => undefined;
    return this.listeners.add(listener);
  }

  getState(): QueryExecution<TStatus> {
    return this.state;
  }

  private async execute(run: Run, sql: string, maxRows: number | undefined): Promise<void> {
    const started = await this.start(run, sql, maxRows);
    if (!started) return;
    if (!(await this.stream(run, started))) return;
    await this.confirm(run, started.queryId);
  }

  /** The started query once its id is known and the run may go on; otherwise `undefined`. */
  private async start(run: Run, sql: string, maxRows: number | undefined): Promise<IdentifiedQuery | undefined> {
    let started: StartedQuery;
    try {
      started = await this.transport.start(sql, { maxRows, signal: run.abort.signal });
    } catch (error) {
      if (this.isStopped(run)) return this.finishStopped(run);
      return this.fail(run, ApiError.from(error, "request_failed"));
    }

    if (!this.isCurrent(run)) {
      this.cancelRemotely(started.queryId ?? undefined);
      void this.release(started);
      return undefined;
    }
    const queryId = started.queryId;
    if (queryId === null) {
      return this.fail(
        run,
        ApiError.fromClientFailure("missing_query_id", "The server did not expose the query identifier"),
      );
    }
    run.queryId = queryId;
    if (run.isCancelRequested) {
      // `cancel()` ran before the id was known, so it could not cancel remotely: the run does it now.
      this.cancelRemotely(queryId);
      return this.finishCancelled(run);
    }
    return { ...started, queryId };
  }

  /** Feeds the sink; `true` when the stream ended cleanly and the run must still be confirmed. */
  private async stream(run: Run, started: IdentifiedQuery): Promise<true | undefined> {
    // `start` already checked, but `execute` resumed a microtask later: a new run or a cancel may sit between.
    if (this.isStopped(run)) {
      void this.release(started);
      return this.finishStopped(run);
    }
    if (!this.open(run, started)) return undefined;
    this.setState({ kind: "streaming", generation: run.generation, queryId: started.queryId });

    try {
      for await (const batch of started.batches) {
        if (this.isStopped(run)) return this.finishStopped(run);
        if (this.sink.push(batch) === "over_budget") {
          this.cancelRemotely(started.queryId);
          return this.fail(
            run,
            ApiError.fromClientFailure("over_budget", "The result exceeds the memory budget of this view"),
          );
        }
      }
    } catch (error) {
      if (this.isStopped(run)) return this.finishStopped(run);
      this.cancelRemotely(started.queryId);
      return this.fail(run, ApiError.from(error, "stream_error"));
    }
    if (this.isStopped(run)) return this.finishStopped(run);
    return true;
  }

  /** Opens the sink for the run; `true` when the run may go on. The sink's subscribers may stop it meanwhile. */
  private open(run: Run, started: IdentifiedQuery): true | undefined {
    run.phase = "streaming";
    try {
      this.sink.open(started.schema);
      if (!this.isStopped(run)) return true;
    } catch (error) {
      if (!this.isStopped(run)) {
        void this.release(started);
        this.cancelRemotely(started.queryId);
        return this.fail(run, ApiError.from(error, "stream_error"));
      }
    }
    void this.release(started);
    return this.finishStopped(run);
  }

  /** A clean end of stream is not success until the server confirms it. */
  private async confirm(run: Run, queryId: string): Promise<void> {
    let status: TStatus;
    try {
      status = await this.transport.status(queryId, { signal: run.abort.signal });
    } catch (error) {
      if (this.isStopped(run)) return this.finishStopped(run);
      return this.fail(run, ApiError.from(error, "unconfirmed"));
    }
    if (this.isStopped(run)) return this.finishStopped(run);
    const state = status.state;
    if (state !== "completed") return this.fail(run, this.unfinishedError(state, status.error));

    this.finish(run, "complete", { kind: "completed", generation: run.generation, queryId, status });
  }

  /** A status that is not `completed`: the server's own error when it gave one, otherwise the state as a code. */
  private unfinishedError(state: UnfinishedState, error: QueryStatus["error"]): ApiError {
    if (!error) return ApiError.fromClientFailure(UNFINISHED_CODES[state], `The server reported the query as ${state}`);
    return new ApiError({ status: 0, code: error.code, message: error.message, isRetryable: false });
  }

  /** Closes the batches of a stream nobody will read, so its download stops. */
  private async release(started: StartedQuery): Promise<void> {
    await started.batches[Symbol.asyncIterator]()
      .return?.()
      ?.catch(() => undefined);
  }

  private setState(next: QueryExecution<TStatus>): void {
    this.state = next;
    this.listeners.tell();
  }

  private isCurrent(run: Run): boolean {
    return !this.isDestroyed && this.current === run;
  }

  /** Whether the run must stop: a newer run replaced it, the controller was destroyed, or it was cancelled. */
  private isStopped(run: Run): boolean {
    return !this.isCurrent(run) || run.isCancelRequested;
  }

  /** Ends a stopped run: a cancelled current run reports `cancelled`; a replaced one says nothing. */
  private finishStopped(run: Run): undefined {
    if (this.isCurrent(run)) this.finishCancelled(run);
    return undefined;
  }

  private cancelRemotely(queryId: string | undefined): void {
    if (queryId) void this.transport.cancel(queryId).catch(() => undefined);
  }

  /** Abandons a run: from here on none of its continuations may touch the state or the sink. */
  private abandon(run: Run): void {
    if (run.phase === "settled") return;
    run.abort.abort();
    this.cancelRemotely(run.queryId);
    this.settle(run, "incomplete");
  }

  /** Marks the run settled, closing the sink when this run had opened it. */
  private settle(run: Run, reason: SinkCloseReason): void {
    const isOpen = run.phase === "streaming";
    // Before the close, whose subscribers may start another run and so settle this one again.
    run.phase = "settled";
    if (isOpen) this.sink.close(reason);
  }

  /** Settles the run and says how it ended, unless a subscriber of the sink replaced it on being told. */
  private finish(run: Run, reason: SinkCloseReason, end: QueryExecution<TStatus>): undefined {
    this.settle(run, reason);
    if (this.isCurrent(run)) this.setState(end);
    return undefined;
  }

  private fail(run: Run, error: ApiError): undefined {
    run.abort.abort();
    return this.finish(run, "incomplete", {
      kind: "failed",
      generation: run.generation,
      queryId: run.queryId,
      error,
    });
  }

  private finishCancelled(run: Run): undefined {
    return this.finish(run, "incomplete", {
      kind: "cancelled",
      generation: run.generation,
      queryId: run.queryId,
    });
  }
}
