import { tableFromArrays, type RecordBatch } from "apache-arrow";
import type { QueryStartOptions, QueryStatus, StartedQuery, TransportCallOptions } from "../../../src/arrow";
import { ScriptedArrowQueryTransport } from "../../../src/testing";
import { describeArrowQueryTransportContract } from "../../../src/testing/vitest";

/** Answers a schema other than the result's. */
class WrongSchemaTransport extends ScriptedArrowQueryTransport {
  override async start(sql: string, options: QueryStartOptions): Promise<StartedQuery> {
    const started = await super.start(sql, options);
    return { ...started, schema: tableFromArrays({ other: Float64Array.of(1) }).schema };
  }
}

/** Never ends its stream, though it still honours abort and failure: a hang that only a timeout catches. */
class EndlessStreamTransport extends ScriptedArrowQueryTransport {
  override async start(sql: string, options: QueryStartOptions): Promise<StartedQuery> {
    const started = await super.start(sql, options);
    return { ...started, batches: EndlessStreamTransport.withoutEnd(started.batches, options.signal) };
  }

  private static async *withoutEnd(
    batches: AsyncIterable<RecordBatch>,
    signal: AbortSignal,
  ): AsyncGenerator<RecordBatch> {
    yield* batches;
    await new Promise<never>((_, reject) =>
      signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))),
    );
  }
}

/** Starts even when its signal has already aborted. */
class IgnoresEarlyAbortTransport extends ScriptedArrowQueryTransport {
  override start(sql: string, options: QueryStartOptions): Promise<StartedQuery> {
    return super.start(sql, options.signal.aborted ? { ...options, signal: new AbortController().signal } : options);
  }
}

/** Keeps streaming after its signal aborts. */
class IgnoresStreamAbortTransport extends ScriptedArrowQueryTransport {
  override async start(sql: string, options: QueryStartOptions): Promise<StartedQuery> {
    if (options.signal.aborted) throw new DOMException("aborted", "AbortError");
    return super.start(sql, { ...options, signal: new AbortController().signal });
  }
}

/** Answers one row more than the server counted. */
class WrongStatusTransport extends ScriptedArrowQueryTransport {
  override async status(queryId: string, options: TransportCallOptions): Promise<QueryStatus> {
    const status = await super.status(queryId, options);
    return { ...status, rows: status.rows + 1 };
  }
}

/** Asks the server for the status even when its signal has already aborted. */
class IgnoresStatusAbortTransport extends ScriptedArrowQueryTransport {
  override status(queryId: string): Promise<QueryStatus> {
    return super.status(queryId, { signal: new AbortController().signal });
  }
}

/** Cancels the query it started, whatever id it is given. */
class OwnIdCancelTransport extends ScriptedArrowQueryTransport {
  private startedId = "";

  override async start(sql: string, options: QueryStartOptions): Promise<StartedQuery> {
    const started = await super.start(sql, options);
    this.startedId = started.queryId ?? "";
    return started;
  }

  override cancel(): Promise<void> {
    return super.cancel(this.startedId);
  }
}

/** Swallows the server's refusal of a cancel. */
class SwallowsCancelRefusalTransport extends ScriptedArrowQueryTransport {
  override async cancel(queryId: string): Promise<void> {
    await super.cancel(queryId).catch(() => undefined);
  }
}

/** Never settles a cancel. */
class HangingCancelTransport extends ScriptedArrowQueryTransport {
  override cancel(): Promise<void> {
    return new Promise<void>(() => undefined);
  }
}

describeArrowQueryTransportContract("WrongSchemaTransport", (scenario) => new WrongSchemaTransport(scenario));
describeArrowQueryTransportContract(
  "ReversedBatchesTransport",
  (scenario) => new ScriptedArrowQueryTransport({ ...scenario, batches: [...scenario.batches].reverse() }),
);
describeArrowQueryTransportContract("EndlessStreamTransport", (scenario) => new EndlessStreamTransport(scenario));
describeArrowQueryTransportContract(
  "IgnoresEarlyAbortTransport",
  (scenario) => new IgnoresEarlyAbortTransport(scenario),
);
describeArrowQueryTransportContract(
  "IgnoresStreamAbortTransport",
  (scenario) => new IgnoresStreamAbortTransport(scenario),
);
describeArrowQueryTransportContract(
  "UnbrokenStreamTransport",
  (scenario) => new ScriptedArrowQueryTransport({ ...scenario, failAfter: undefined }),
);
describeArrowQueryTransportContract(
  "AnyRequestTransport",
  (scenario) => new ScriptedArrowQueryTransport({ ...scenario, request: undefined }),
);
describeArrowQueryTransportContract(
  "AnyQueryIdTransport",
  (scenario) => new ScriptedArrowQueryTransport({ ...scenario, queryId: undefined }, { queryId: scenario.queryId }),
);
describeArrowQueryTransportContract("WrongStatusTransport", (scenario) => new WrongStatusTransport(scenario));
describeArrowQueryTransportContract(
  "IgnoresStatusAbortTransport",
  (scenario) => new IgnoresStatusAbortTransport(scenario),
);
describeArrowQueryTransportContract("OwnIdCancelTransport", (scenario) => new OwnIdCancelTransport(scenario));
describeArrowQueryTransportContract(
  "SwallowsCancelRefusalTransport",
  (scenario) => new SwallowsCancelRefusalTransport(scenario),
);
describeArrowQueryTransportContract("HangingCancelTransport", (scenario) => new HangingCancelTransport(scenario));
