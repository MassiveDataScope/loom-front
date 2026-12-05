import { ApiError } from "../core/index.js";
import type { ArrowQueryTransport, QueryStatus, StartedQuery } from "./query-transport.js";
import type { BatchSink } from "./result-buffer.js";

export type QueryExecution =
  | { readonly kind: "idle" }
  | { readonly kind: "starting"; readonly generation: number }
  | { readonly kind: "streaming"; readonly generation: number; readonly queryId: string }
  | { readonly kind: "cancelling"; readonly generation: number; readonly queryId?: string }
  | {
      readonly kind: "completed";
      readonly generation: number;
      readonly queryId: string;
      readonly rows: number;
      readonly bytes: number;
      readonly truncated: boolean;
      readonly snapshots: Readonly<Record<string, number>>;
    }
  | { readonly kind: "failed"; readonly generation: number; readonly queryId?: string; readonly error: ApiError }
  | { readonly kind: "cancelled"; readonly generation: number; readonly queryId?: string };

export interface QueryController {
  /** Returns the generation of the run just started, so a consumer can tell its own answer apart from a later one. */
  run(sql: string, options?: { maxRows?: number }): number;
  cancel(): void;
  /** Stops everything without notifying. The sink is closed, never disposed: its creator owns it. */
  destroy(): void;
  subscribe(listener: () => void): () => void;
  /** Same reference until the state changes. */
  getState(): QueryExecution;
}

export interface ArrowQueryControllerDependencies {
  readonly transport: ArrowQueryTransport;
  readonly sink: BatchSink;
}

/**
 * Client codes of a broken stream, by the error's `name`: a name survives a second copy of the library in the
 * bundle, where `instanceof` would not.
 */
const STREAM_ERROR_CODES: Readonly<Record<string, string>> = {
  ArrowStreamTruncatedError: "stream_incomplete",
  ArrowStreamLimitError: "client_limit_exceeded",
};

interface Run {
  readonly generation: number;
  readonly abort: AbortController;
  queryId?: string;
  cancelRequested: boolean;
  sinkOpen: boolean;
  /** Set once a terminal state was published: nothing is left to abort or cancel remotely. */
  settled: boolean;
}

/**
 * Runs one Arrow query at a time through an `ArrowQueryTransport` into a `BatchSink`. A new run abandons the
 * previous one (cancelled remotely) and every late continuation of an abandoned run is ignored.
 * `subscribe` and `getState` are bound, for `useSyncExternalStore`.
 */
export class ArrowQueryController implements QueryController {
  private readonly transport: ArrowQueryTransport;
  private readonly sink: BatchSink;
  private readonly listeners = new Set<() => void>();
  private state: QueryExecution = { kind: "idle" };
  private generation = 0;
  private current: Run | undefined;
  private destroyed = false;

  constructor({ transport, sink }: ArrowQueryControllerDependencies) {
    this.transport = transport;
    this.sink = sink;
    this.subscribe = this.subscribe.bind(this);
    this.getState = this.getState.bind(this);
  }

  run(sql: string, options?: { maxRows?: number }): number {
    if (this.destroyed) return this.generation;
    if (this.current) this.abandon(this.current);
    this.sink.reset();
    const run: Run = {
      generation: ++this.generation,
      abort: new AbortController(),
      cancelRequested: false,
      sinkOpen: false,
      settled: false,
    };
    this.current = run;
    this.setState({ kind: "starting", generation: run.generation });
    void this.execute(run, sql, options?.maxRows);
    return run.generation;
  }

  cancel(): void {
    const run = this.current;
    if (this.destroyed || !run || (this.state.kind !== "starting" && this.state.kind !== "streaming")) return;
    run.cancelRequested = true;
    this.setState({ kind: "cancelling", generation: run.generation, queryId: run.queryId });
    this.cancelRemotely(run.queryId);
    run.abort.abort();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.listeners.clear();
    if (this.current) this.abandon(this.current);
    this.current = undefined;
  }

  subscribe(listener: () => void): () => void {
    if (this.destroyed) return () => undefined;
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getState(): QueryExecution {
    return this.state;
  }

  private async execute(run: Run, sql: string, maxRows: number | undefined): Promise<void> {
    const started = await this.start(run, sql, maxRows);
    if (!started) return;
    const isStreamed = await this.stream(run, started);
    if (!isStreamed) return;
    await this.confirm(run);
  }

  /** The started query once its id is known and the run is still the current one; otherwise `undefined`. */
  private async start(run: Run, sql: string, maxRows: number | undefined): Promise<StartedQuery | undefined> {
    let started: StartedQuery;
    try {
      started = await this.transport.start(sql, { maxRows, signal: run.abort.signal });
    } catch (error) {
      if (!this.isCurrent(run)) return undefined;
      if (run.cancelRequested) return this.finishCancelled(run);
      return this.fail(run, this.apiErrorOf(error, "request_failed"));
    }

    if (!this.isCurrent(run)) {
      this.cancelRemotely(started.queryId ?? undefined);
      return undefined;
    }
    if (started.queryId === null) {
      return this.fail(run, ApiError.fromClientFailure("missing_query_id", "The server did not expose the query identifier"));
    }
    run.queryId = started.queryId;
    if (run.cancelRequested) {
      this.cancelRemotely(run.queryId);
      return this.finishCancelled(run);
    }
    return started;
  }

  /** Feeds the sink; `true` when the stream ended cleanly and the run must still be confirmed. */
  private async stream(run: Run, started: StartedQuery): Promise<boolean> {
    const queryId = run.queryId ?? "";
    this.sink.open(started.schema);
    run.sinkOpen = true;
    this.setState({ kind: "streaming", generation: run.generation, queryId });

    try {
      for await (const batch of started.batches) {
        if (!this.isCurrent(run)) return false;
        if (run.cancelRequested) break;
        if (this.sink.push(batch) === "over_budget") {
          this.cancelRemotely(queryId);
          this.fail(run, ApiError.fromClientFailure("over_budget", "The result exceeds the memory budget of this view"));
          return false;
        }
      }
    } catch (error) {
      if (!this.isCurrent(run)) return false;
      if (run.cancelRequested) {
        this.finishCancelled(run);
        return false;
      }
      this.cancelRemotely(queryId);
      this.fail(run, this.apiErrorOf(error, "stream_error"));
      return false;
    }
    if (!this.isCurrent(run)) return false;
    if (run.cancelRequested) {
      this.finishCancelled(run);
      return false;
    }
    return true;
  }

  /** A clean end of stream is not success until the server confirms it. */
  private async confirm(run: Run): Promise<void> {
    const queryId = run.queryId ?? "";
    let status: QueryStatus;
    try {
      status = await this.transport.status(queryId, run.abort.signal);
    } catch (error) {
      if (!this.isCurrent(run)) return;
      if (run.cancelRequested) return void this.finishCancelled(run);
      return void this.fail(run, this.apiErrorOf(error, "unconfirmed"));
    }
    if (!this.isCurrent(run)) return;
    if (run.cancelRequested) return void this.finishCancelled(run);
    if (status.state !== "completed") {
      const code = status.error?.code ?? `query_${status.state}`;
      const message = status.error?.message ?? `The server reported the query as ${status.state}`;
      return void this.fail(run, ApiError.fromClientFailure(code, message));
    }

    run.settled = true;
    this.closeSink(run, "complete");
    this.setState({
      kind: "completed",
      generation: run.generation,
      queryId,
      rows: status.rows,
      bytes: status.bytes,
      truncated: status.truncated,
      snapshots: status.snapshots,
    });
  }

  /** Any failure as an `ApiError`: a broken stream by its name, an `ApiError` as it is, anything else with `fallbackCode`. */
  private apiErrorOf(error: unknown, fallbackCode: string): ApiError {
    if (error instanceof ApiError) return error;
    const name = error instanceof Error ? error.name : "";
    const code = STREAM_ERROR_CODES[name];
    if (code === undefined) return ApiError.from(error, fallbackCode);
    return ApiError.fromClientFailure(code, error instanceof Error ? error.message : "Unexpected failure", error);
  }

  private setState(next: QueryExecution): void {
    this.state = next;
    for (const listener of [...this.listeners]) listener();
  }

  private isCurrent(run: Run): boolean {
    return !this.destroyed && this.current === run;
  }

  private cancelRemotely(queryId: string | undefined): void {
    if (queryId) void this.transport.cancel(queryId).catch(() => undefined);
  }

  /** Abandons a run: from here on none of its continuations may touch the state or the sink. */
  private abandon(run: Run): void {
    if (run.settled) return;
    run.settled = true;
    run.abort.abort();
    this.cancelRemotely(run.queryId);
    this.closeSink(run, "incomplete");
  }

  private closeSink(run: Run, reason: "complete" | "incomplete"): void {
    if (!run.sinkOpen) return;
    run.sinkOpen = false;
    this.sink.close(reason);
  }

  private fail(run: Run, error: ApiError): undefined {
    run.settled = true;
    run.abort.abort();
    this.closeSink(run, "incomplete");
    this.setState({ kind: "failed", generation: run.generation, queryId: run.queryId, error });
    return undefined;
  }

  private finishCancelled(run: Run): undefined {
    run.settled = true;
    this.closeSink(run, "incomplete");
    this.setState({ kind: "cancelled", generation: run.generation, queryId: run.queryId });
    return undefined;
  }
}
