import type { RecordBatch, Schema } from "apache-arrow";
import type {
  ArrowQueryTransport,
  QueryStartOptions,
  QueryStatus,
  StartedQuery,
  TransportCallOptions,
} from "../arrow/index.js";

/** The query a server expects to be asked: the SQL and the row limit the transport must send. */
export interface ExpectedRequest {
  readonly sql: string;
  readonly maxRows?: number;
}

/**
 * What a transport serves for one query: the double plays it, and a consumer's transport is built to serve it
 * from a fake server. When `request` and `queryId` are set, that server answers only that request and that id,
 * and refuses any other: a transport that loses the SQL, the limit or the id then fails.
 */
export interface TransportScenario<TStatus extends QueryStatus = QueryStatus> {
  /** When set, the only request the server serves; any other SQL or row limit is refused. */
  readonly request?: ExpectedRequest;
  /** When set, the id the server gives the query; `status` refuses any other id. */
  readonly queryId?: string;
  /** The result's schema, which every batch shares. */
  readonly schema: Schema;
  /** The batches the stream delivers, in order. */
  readonly batches: readonly RecordBatch[];
  /** What `status` answers once the stream has ended. */
  readonly status: TStatus;
  /** When set, the stream rejects after delivering this many batches. */
  readonly failAfter?: number;
}

export interface ScriptedTransportOptions {
  /** Each `start` waits until the test calls `releaseStart`, so a test can order the races it needs. */
  readonly holdStarts?: boolean;
  /** Streams deliver nothing on their own: the test feeds each one with `emit`, `fail` and `end`. */
  readonly holdStreams?: boolean;
  /**
   * The id every start answers, over the scenario's own: `q-1`, `q-2`… when neither sets one; null plays a
   * server whose id cannot be read.
   */
  readonly queryId?: string | null;
}

/** What fetch says when its signal aborts: a `DOMException` named `AbortError`. */
const ABORTED = "The query was aborted.";

/** What the double answers to a request or an id its scenario does not serve, as a server's 4xx would. */
class ScriptedRefusalError extends Error {
  override readonly name = "ScriptedRefusalError";
}

interface HeldStart {
  readonly resolve: () => void;
  readonly reject: (reason: unknown) => void;
}

type QueuedStep = { readonly batch: RecordBatch } | { readonly error: Error } | { readonly isDone: true };

/** One query's stream: it plays the scenario, or waits for the test to feed it; it honours the abort signal. */
export class ScriptedBatchStream {
  readonly batches: AsyncGenerator<RecordBatch>;
  private readonly queue: QueuedStep[] = [];
  private wake: (() => void) | undefined;

  constructor(private readonly signal: AbortSignal) {
    signal.addEventListener("abort", () => this.wake?.());
    this.batches = this.read();
  }

  emit(batch: RecordBatch): void {
    this.enqueue({ batch });
  }

  fail(error: Error): void {
    this.enqueue({ error });
  }

  end(): void {
    this.enqueue({ isDone: true });
  }

  /** Queues every batch of `scenario`, then its end, or its failure after `failAfter` batches. */
  play(scenario: TransportScenario<QueryStatus>): void {
    const { batches, failAfter } = scenario;
    for (const batch of batches.slice(0, failAfter ?? batches.length)) this.emit(batch);
    if (failAfter === undefined) {
      this.end();
      return;
    }
    const error = new Error(`the scenario breaks the stream after ${failAfter} batches`);
    error.name = "ScriptedStreamError";
    this.fail(error);
  }

  private enqueue(step: QueuedStep): void {
    this.queue.push(step);
    this.wake?.();
  }

  private async *read(): AsyncGenerator<RecordBatch> {
    while (true) {
      if (this.signal.aborted) throw new DOMException(ABORTED, "AbortError");
      const next = this.queue.shift();
      if (!next) {
        await new Promise<void>((resolve) => (this.wake = resolve));
        continue;
      }
      if ("error" in next) throw next.error;
      if ("isDone" in next) return;
      yield next.batch;
    }
  }
}

/**
 * An `ArrowQueryTransport` in memory that serves a `TransportScenario`. It records every stream it opens and every
 * cancellation, and it can hold starts and streams so that a test decides when each step happens. `TStatus` is the
 * product's own status, when its transport returns a wider one.
 */
export class ScriptedArrowQueryTransport<
  TStatus extends QueryStatus = QueryStatus,
> implements ArrowQueryTransport<TStatus> {
  readonly streams: ScriptedBatchStream[] = [];
  readonly cancels: string[] = [];
  private readonly heldStarts: HeldStart[] = [];

  constructor(
    private readonly scenario: TransportScenario<TStatus>,
    private readonly options: ScriptedTransportOptions = {},
  ) {}

  async start(sql: string, { signal, maxRows }: QueryStartOptions): Promise<StartedQuery> {
    if (signal.aborted) throw new DOMException(ABORTED, "AbortError");
    if (!this.isServed(sql, maxRows))
      throw new ScriptedRefusalError(`the scenario does not serve ${JSON.stringify({ sql, maxRows })}`);
    if (this.options.holdStarts) await this.hold(signal);
    const stream = new ScriptedBatchStream(signal);
    this.streams.push(stream);
    if (!this.options.holdStreams) stream.play(this.scenario);
    return { queryId: this.nextQueryId(), schema: this.scenario.schema, batches: stream.batches };
  }

  async status(queryId: string, { signal }: TransportCallOptions): Promise<TStatus> {
    if (signal.aborted) throw new DOMException(ABORTED, "AbortError");
    this.refuseUnknown(queryId);
    return this.scenario.status;
  }

  async cancel(queryId: string): Promise<void> {
    this.cancels.push(queryId);
    this.refuseUnknown(queryId);
  }

  /**
   * Lets the oldest held start go on, or rejects it with `error`.
   *
   * @throws Error when no start is held.
   */
  releaseStart(error?: unknown): void {
    const held = this.heldStarts.shift();
    if (!held) throw new Error("no start is held");
    if (error === undefined) held.resolve();
    else held.reject(error);
  }

  private refuseUnknown(queryId: string): void {
    const served = this.scenario.queryId;
    if (served !== undefined && queryId !== served)
      throw new ScriptedRefusalError(`the scenario has no query ${queryId}`);
  }

  private isServed(sql: string, maxRows: number | undefined): boolean {
    const { request } = this.scenario;
    return request === undefined || (sql === request.sql && maxRows === request.maxRows);
  }

  private nextQueryId(): string | null {
    if (this.options.queryId !== undefined) return this.options.queryId;
    return this.scenario.queryId ?? `q-${this.streams.length}`;
  }

  private hold(signal: AbortSignal): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        const index = this.heldStarts.indexOf(held);
        if (index >= 0) this.heldStarts.splice(index, 1);
        reject(new DOMException(ABORTED, "AbortError"));
      };
      const settle = (step: () => void) => {
        signal.removeEventListener("abort", onAbort);
        step();
      };
      const held: HeldStart = { resolve: () => settle(resolve), reject: (reason) => settle(() => reject(reason)) };
      this.heldStarts.push(held);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }
}
