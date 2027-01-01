import { describe, expect, it, vi } from "vitest";
import type { RecordBatch, Schema } from "apache-arrow";
import {
  ArrowQueryController,
  ArrowStreamLimitError,
  ArrowStreamTruncatedError,
  type ArrowQueryTransport,
  type QueryStatus,
} from "../../../src/arrow";
import { ApiError } from "../../../src/core";
import { ScriptedArrowQueryTransport } from "../../../src/testing";
import { RecordingBatchSink } from "../../support/arrow-doubles";
import { mulberry32, recordBatchOf } from "../../support/test-vectors";

function batch(tag: number): RecordBatch {
  return recordBatchOf({ id: new BigInt64Array([BigInt(tag)]) });
}

const SCHEMA: Schema = batch(0).schema;
const COMPLETED: QueryStatus = { state: "completed", rows: 1, isTruncated: false };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function named(name: string): Error {
  const error = new Error(name);
  error.name = name;
  return error;
}

interface ControllerHarnessOptions {
  readonly queryId?: string | null;
  readonly status?: () => Promise<QueryStatus>;
}

/** A controller over the scripted transport, whose starts the test releases and whose streams it feeds; it records every state. */
class ControllerHarness {
  readonly sink = new RecordingBatchSink();
  readonly states: string[] = [];
  readonly transport: ScriptedArrowQueryTransport;
  readonly controller: ArrowQueryController;

  constructor(options: ControllerHarnessOptions = {}) {
    const queryId = options.queryId === undefined ? {} : { queryId: options.queryId };
    this.transport = new ScriptedArrowQueryTransport(
      { schema: SCHEMA, batches: [], status: COMPLETED },
      { holdStarts: true, holdStreams: true, ...queryId },
    );
    vi.spyOn(this.transport, "start");
    vi.spyOn(this.transport, "cancel");
    vi.spyOn(this.transport, "status").mockImplementation(options.status ?? (async () => COMPLETED));
    this.controller = new ArrowQueryController({ transport: this.transport, sink: this.sink });
    this.controller.subscribe(() => this.states.push(this.controller.getState().kind));
  }
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("QueryController", () => {
  it("ends as cancelled when a cancelled start still answers, without a query id", async () => {
    const harness = new ControllerHarness();
    const start = deferred<Awaited<ReturnType<ArrowQueryTransport["start"]>>>();
    vi.mocked(harness.transport.start).mockReturnValue(start.promise);
    harness.controller.run("select 1");

    harness.controller.cancel();
    start.resolve({ queryId: null, schema: SCHEMA, batches: (async function* () {})() });
    await flush();

    expect(harness.controller.getState().kind).toBe("cancelled");
    expect(harness.states).toEqual(["starting", "cancelling", "cancelled"]);
    expect(harness.sink.events).toEqual([]);
  });

  it("completes only after a valid end of stream and a completed status", async () => {
    const harness = new ControllerHarness();
    expect(harness.controller.getState()).toEqual({ kind: "idle" });
    harness.controller.run("select 1", { maxRows: 5 });
    expect(harness.controller.getState().kind).toBe("starting");

    harness.transport.releaseStart();
    await flush();
    expect(harness.controller.getState()).toMatchObject({ kind: "streaming", queryId: "q-1" });

    harness.transport.streams[0]?.emit(batch(1));
    harness.transport.streams[0]?.end();
    await flush();

    expect(harness.controller.getState()).toMatchObject({
      kind: "completed",
      queryId: "q-1",
      status: { rows: 1, isTruncated: false },
    });
    expect(harness.sink.events).toEqual(["open", "push:1", "close:complete"]);
    expect(harness.states).toEqual(["starting", "streaming", "completed"]);
    expect(harness.transport.start).toHaveBeenCalledWith("select 1", expect.objectContaining({ maxRows: 5 }));
  });

  it("completes with a product's wider status, and keeps all of it in its state", async () => {
    const wider = { ...COMPLETED, rows: 2, snapshots: { orders: 4 }, bytes: 512 };
    const harness = new ControllerHarness({ status: async () => wider });
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();
    harness.transport.streams[0]?.end();
    await flush();

    expect(harness.controller.getState()).toEqual({ kind: "completed", generation: 1, queryId: "q-1", status: wider });
  });

  it("returns the generation of the run just started, increasing on every call", () => {
    const harness = new ControllerHarness();
    expect(harness.controller.run("select 1")).toBe(1);
    expect(harness.controller.run("select 2")).toBe(2);
  });

  it("keeps the same state reference until the state changes", () => {
    const harness = new ControllerHarness();
    expect(harness.controller.getState()).toBe(harness.controller.getState());
    harness.controller.run("select 1");
    expect(harness.controller.getState()).toBe(harness.controller.getState());
  });

  it("fails with the server error when the request is rejected before streaming", async () => {
    const harness = new ControllerHarness();
    harness.controller.run("delete from orders");
    harness.transport.releaseStart(
      new ApiError({ status: 400, code: "sql_not_allowed", message: "Only read queries" }),
    );
    await flush();

    expect(harness.controller.getState()).toMatchObject({ kind: "failed", error: { code: "sql_not_allowed" } });
    expect(harness.sink.events).toEqual([]);
  });

  it.each([
    ["ArrowStreamTruncatedError", () => new ArrowStreamTruncatedError(), "stream_incomplete"],
    ["ArrowStreamLimitError", () => new ArrowStreamLimitError(8), "client_limit_exceeded"],
    ["SomethingElse", () => named("SomethingElse"), "stream_error"],
  ])("never reports success when the stream breaks with %s", async (_name, breakage, code) => {
    const harness = new ControllerHarness();
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();
    harness.transport.streams[0]?.emit(batch(1));
    harness.transport.streams[0]?.fail(breakage());
    await flush();

    expect(harness.controller.getState()).toMatchObject({ kind: "failed", queryId: "q-1", error: { code } });
    expect(harness.sink.events).toEqual(["open", "push:1", "close:incomplete"]);
    expect(harness.transport.status).not.toHaveBeenCalled();
    expect(harness.transport.cancel).toHaveBeenCalledWith("q-1");
  });

  it("fails when the server does not confirm completion", async () => {
    const failed = new ControllerHarness({
      status: async () => ({ ...COMPLETED, state: "failed", error: { code: "storage", message: "S3 lost" } }),
    });
    failed.controller.run("select 1");
    failed.transport.releaseStart();
    await flush();
    failed.transport.streams[0]?.end();
    await flush();
    expect(failed.controller.getState()).toMatchObject({
      kind: "failed",
      error: { code: "storage", message: "S3 lost" },
    });
    expect(failed.sink.events).toEqual(["open", "close:incomplete"]);

    const unreachable = new ControllerHarness({
      status: async () => Promise.reject(new ApiError({ status: 404, code: "not_found", message: "Unknown query" })),
    });
    unreachable.controller.run("select 1");
    unreachable.transport.releaseStart();
    await flush();
    unreachable.transport.streams[0]?.end();
    await flush();
    expect(unreachable.controller.getState()).toMatchObject({ kind: "failed", error: { code: "not_found" } });
  });

  it("aborts and fails when the server query id is not readable", async () => {
    const harness = new ControllerHarness({ queryId: null });
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();

    expect(harness.controller.getState()).toMatchObject({ kind: "failed", error: { code: "missing_query_id" } });
    expect(harness.sink.events).toEqual([]);
    expect(harness.transport.cancel).not.toHaveBeenCalled();
    const signal = vi.mocked(harness.transport.start).mock.calls[0]?.[1].signal;
    expect(signal?.aborted).toBe(true);
  });

  it("fails, stops the query and leaves nothing half open when the sink cannot open", async () => {
    const harness = new ControllerHarness();
    vi.spyOn(harness.sink, "open").mockImplementation(() => {
      throw new Error("no room for this schema");
    });
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();

    expect(harness.controller.getState()).toMatchObject({
      kind: "failed",
      queryId: "q-1",
      error: { code: "stream_error" },
    });
    expect(harness.states).toEqual(["starting", "failed"]);
    expect(harness.transport.cancel).toHaveBeenCalledWith("q-1");
    expect(harness.sink.events).toEqual(["close:incomplete"]);
    await expect(harness.transport.streams[0]?.batches.next()).resolves.toMatchObject({ done: true });
  });

  it("reports a cancel asked for from inside an open that then fails as cancelled", async () => {
    const harness = new ControllerHarness();
    vi.spyOn(harness.sink, "open").mockImplementation(() => {
      harness.controller.cancel();
      throw new Error("no room for this schema");
    });
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();

    expect(harness.states).toEqual(["starting", "cancelling", "cancelled"]);
    expect(harness.transport.cancel).toHaveBeenCalledTimes(1);
  });

  it("leaves the sink to the new run when one starts from inside an open that then fails", async () => {
    const harness = new ControllerHarness();
    vi.spyOn(harness.sink, "open").mockImplementationOnce(() => {
      harness.controller.run("select 2");
      throw new Error("no room for this schema");
    });
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();

    expect(harness.controller.getState()).toEqual({ kind: "starting", generation: 2 });
    expect(harness.sink.resets).toBe(2);
    harness.transport.releaseStart();
    await flush();
    expect(harness.controller.getState()).toMatchObject({ kind: "streaming", generation: 2 });
  });

  it("leaves a new run alone when it starts from inside an open that works", async () => {
    const harness = new ControllerHarness();
    vi.spyOn(harness.sink, "open").mockImplementationOnce(() => {
      harness.controller.run("select 2");
    });
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();

    expect(harness.controller.getState()).toEqual({ kind: "starting", generation: 2 });
    expect(harness.states).toEqual(["starting", "starting"]);
    await expect(harness.transport.streams[0]?.batches.next()).resolves.toMatchObject({ done: true });
  });

  it("never says it streams after a cancel from inside an open", async () => {
    const harness = new ControllerHarness();
    vi.spyOn(harness.sink, "open").mockImplementation(() => harness.controller.cancel());
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();

    expect(harness.states).toEqual(["starting", "cancelling", "cancelled"]);
    expect(harness.sink.events).toEqual(["close:incomplete"]);
  });

  it("closes the sink and stays silent when destroyed from inside an open", async () => {
    const harness = new ControllerHarness();
    vi.spyOn(harness.sink, "open").mockImplementation(() => harness.controller.destroy());
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();

    expect(harness.states).toEqual(["starting"]);
    expect(harness.sink.events).toEqual(["close:incomplete"]);
  });

  it.each(["complete", "incomplete"] as const)(
    "never writes the end of a run over the one its %s close started",
    async (reason) => {
      const harness = new ControllerHarness();
      const close = vi.spyOn(harness.sink, "close").mockImplementationOnce(() => {
        harness.controller.run("select 2");
      });
      harness.controller.run("select 1");
      harness.transport.releaseStart();
      await flush();
      if (reason === "complete") harness.transport.streams[0]?.end();
      else harness.transport.streams[0]?.fail(new Error("broken"));
      await flush();

      expect(close).toHaveBeenCalledExactlyOnceWith(reason);
      expect(harness.controller.getState()).toEqual({ kind: "starting", generation: 2 });
    },
  );

  it("goes on to the end, and tells the others, when a subscriber throws", async () => {
    const reported = vi.fn();
    vi.stubGlobal("reportError", reported);
    const harness = new ControllerHarness();
    const failure = new Error("a broken subscriber");
    harness.controller.subscribe(() => {
      throw failure;
    });
    const last = vi.fn();
    harness.controller.subscribe(last);
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();
    harness.transport.streams[0]?.end();
    await flush();
    vi.unstubAllGlobals();

    expect(harness.states).toEqual(["starting", "streaming", "completed"]);
    expect(last).toHaveBeenCalledTimes(3);
    expect(reported).toHaveBeenCalledWith(failure);
  });

  it("stops and fails when the sink runs out of budget", async () => {
    const harness = new ControllerHarness();
    harness.sink.pushResult = "over_budget";
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();
    harness.transport.streams[0]?.emit(batch(1));
    await flush();

    expect(harness.controller.getState()).toMatchObject({ kind: "failed", error: { code: "over_budget" } });
    expect(harness.transport.cancel).toHaveBeenCalledWith("q-1");
  });

  it("cancels before headers without a remote cancellation", async () => {
    const harness = new ControllerHarness();
    harness.controller.run("select 1");
    harness.controller.cancel();
    expect(harness.controller.getState().kind).toBe("cancelling");
    await flush();

    expect(harness.controller.getState().kind).toBe("cancelled");
    expect(harness.transport.cancel).not.toHaveBeenCalled();
    expect(harness.sink.events).toEqual([]);
  });

  it("cancels while streaming by aborting and asking the server to stop", async () => {
    const harness = new ControllerHarness();
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();
    harness.transport.streams[0]?.emit(batch(1));
    await flush();
    harness.controller.cancel();
    await flush();

    expect(harness.controller.getState()).toMatchObject({ kind: "cancelled", queryId: "q-1" });
    expect(harness.transport.cancel).toHaveBeenCalledWith("q-1");
    expect(harness.sink.events).toEqual(["open", "push:1", "close:incomplete"]);
    expect(harness.states).toEqual(["starting", "streaming", "cancelling", "cancelled"]);
  });

  it("ignores cancel when nothing is running and survives a failing remote cancel", async () => {
    const harness = new ControllerHarness();
    harness.controller.cancel();
    expect(harness.controller.getState().kind).toBe("idle");

    vi.mocked(harness.transport.cancel).mockRejectedValue(new Error("boom"));
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();
    harness.controller.cancel();
    await flush();
    expect(harness.controller.getState().kind).toBe("cancelled");
  });

  it("closes the previous result before a new run opens the sink again", async () => {
    const harness = new ControllerHarness();
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();
    harness.transport.streams[0]?.emit(batch(1));
    await flush();

    harness.controller.run("select 2");
    harness.transport.releaseStart();
    await flush();
    harness.transport.streams[1]?.emit(batch(2));
    harness.transport.streams[1]?.end();
    await flush();

    expect(harness.sink.events).toEqual(["open", "push:2", "close:complete"]);
    expect(harness.sink.resets).toBe(2);
    expect(harness.controller.getState()).toMatchObject({ kind: "completed", queryId: "q-2" });
    expect(harness.transport.cancel).toHaveBeenCalledWith("q-1");
    expect(harness.states).not.toContain("cancelled");
  });

  it("never lets an obsolete run touch the view, whatever the resolution order", async () => {
    for (let seed = 1; seed <= 100; seed++) {
      const random = mulberry32(seed);
      const sink = new RecordingBatchSink();
      const gates: Array<ReturnType<typeof deferred<void>>> = [];
      // Worst case transport: it ignores abort, so stale runs really do resolve late.
      const transport: ArrowQueryTransport = {
        start: async (sql) => {
          const gate = deferred<void>();
          gates.push(gate);
          await gate.promise;
          const tag = Number(sql);
          return {
            queryId: `q-${tag}`,
            schema: SCHEMA,
            batches: (async function* () {
              yield batch(tag);
              await flush();
              yield batch(tag);
            })(),
          };
        },
        status: async () => COMPLETED,
        cancel: async () => undefined,
      };
      const controller = new ArrowQueryController({ transport, sink });
      const runs = 2 + Math.floor(random() * 4);
      for (let run = 1; run <= runs; run++) controller.run(String(run));

      const order = gates.map((_, index) => index).sort(() => random() - 0.5);
      for (const index of order) {
        gates[index]?.resolve();
        if (random() < 0.5) await flush();
      }
      for (let turn = 0; turn < 6; turn++) await flush();

      expect(controller.getState(), `seed ${seed}`).toMatchObject({ kind: "completed", queryId: `q-${runs}` });
      const pushes = sink.events.filter((event) => event.startsWith("push:"));
      expect(pushes, `seed ${seed}`).toEqual([`push:${runs}`, `push:${runs}`]);
      expect(
        sink.events.filter((event) => event === "open"),
        `seed ${seed}`,
      ).toHaveLength(1);
    }
  });

  it("discards the previous result as soon as a new run starts, even if that run never streams", async () => {
    const harness = new ControllerHarness();
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();
    harness.transport.streams[0]?.emit(batch(1));
    harness.transport.streams[0]?.end();
    await flush();
    expect(harness.sink.events).toEqual(["open", "push:1", "close:complete"]);

    harness.controller.run("delete from orders");
    expect(harness.sink.resets).toBe(2);
    expect(harness.sink.events).toEqual([]);
    harness.transport.releaseStart(
      new ApiError({ status: 400, code: "sql_not_allowed", message: "Only read queries" }),
    );
    await flush();

    expect(harness.controller.getState()).toMatchObject({ kind: "failed", error: { code: "sql_not_allowed" } });
    expect(harness.sink.events).toEqual([]);
  });

  it("never asks the server to cancel a query that already finished", async () => {
    const harness = new ControllerHarness();
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();
    harness.transport.streams[0]?.end();
    await flush();
    expect(harness.controller.getState().kind).toBe("completed");

    harness.controller.run("select 2");
    harness.controller.destroy();
    await flush();
    expect(harness.transport.cancel).not.toHaveBeenCalledWith("q-1");
  });

  it("does not cancel remotely after a failure that was already reported", async () => {
    const harness = new ControllerHarness({
      status: async () => ({ ...COMPLETED, state: "failed", error: { code: "storage", message: "S3 lost" } }),
    });
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();
    harness.transport.streams[0]?.end();
    await flush();
    harness.controller.destroy();
    expect(harness.transport.cancel).not.toHaveBeenCalled();
  });

  it("destroys silently without disposing the sink", async () => {
    const harness = new ControllerHarness();
    harness.controller.run("select 1");
    harness.transport.releaseStart();
    await flush();
    harness.transport.streams[0]?.emit(batch(1));
    await flush();
    const before = harness.states.length;

    harness.controller.destroy();
    await flush();

    expect(harness.states).toHaveLength(before);
    expect(harness.sink.events).toEqual(["open", "push:1", "close:incomplete"]);
    expect(harness.transport.cancel).toHaveBeenCalledWith("q-1");
    harness.controller.run("select 2");
    expect(harness.transport.start).toHaveBeenCalledTimes(1);
  });
});

describe("QueryController between a resolved start and the stream (architecture review)", () => {
  /** Runs `act` `hops` microtasks after the first start resolves, so some value of `hops` lands in any gap. */
  function afterStartResolves(harness: ControllerHarness, hops: number, act: () => void): void {
    let chain = Promise.resolve();
    for (let hop = 0; hop < hops; hop++) chain = chain.then(() => undefined);
    void chain.then(act);
    harness.transport.releaseStart();
  }

  function trackedStates(harness: ControllerHarness): string[] {
    const states: string[] = [];
    harness.controller.subscribe(() => {
      const state = harness.controller.getState();
      states.push(`${state.kind}:${"generation" in state ? state.generation : 0}`);
    });
    return states;
  }

  it.each([1, 2, 3, 4, 5, 6])("a new run %i microtasks later never sees the old run reopen the sink", async (hops) => {
    const harness = new ControllerHarness();
    const states = trackedStates(harness);
    harness.controller.run("first");
    await flush();
    afterStartResolves(harness, hops, () => harness.controller.run("second"));
    await flush();

    expect(harness.sink.events).toEqual([]);
    const fromSecond = states.slice(states.indexOf("starting:2"));
    expect(fromSecond.filter((entry) => entry.endsWith(":1"))).toEqual([]);
    expect(harness.controller.getState()).toMatchObject({ kind: "starting", generation: 2 });
  });

  it.each([1, 2, 3, 4, 5, 6])("a cancel %i microtasks later is never overwritten by streaming", async (hops) => {
    const harness = new ControllerHarness();
    const states = trackedStates(harness);
    harness.controller.run("first");
    await flush();
    afterStartResolves(harness, hops, () => harness.controller.cancel());
    await flush();

    const fromCancel = states.slice(states.indexOf("cancelling:1"));
    expect(fromCancel).not.toContain("streaming:1");
    expect(harness.controller.getState().kind).toBe("cancelled");
  });
});
