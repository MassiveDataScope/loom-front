import { describe, expect, it } from "vitest";
import { ApiError } from "../../../src/core";
import {
  DEFAULT_MAX_EVENT_BYTES,
  EventChannel,
  type EventChannelOptions,
  type OpenEventStream,
} from "../../../src/live/event-channel";
import type { ServerEvent } from "../../../src/live/server-event";
import { ManualTime } from "../../support/manual-time";

type OpenInit = Parameters<OpenEventStream>[0];

/** One call to `open`, answered by hand, with the body the test feeds. */
class Attempt {
  isCancelled = false;
  private resolve!: (response: Response) => void;
  private reject!: (error: unknown) => void;
  private body!: ReadableStreamDefaultController<Uint8Array>;
  readonly response = new Promise<Response>((resolve, reject) => {
    this.resolve = resolve;
    this.reject = reject;
  });

  constructor(readonly init: OpenInit) {}

  answer(status = 200, headers: Record<string, string> = { "content-type": "text/event-stream" }): void {
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.body = controller;
      },
      cancel: () => {
        this.isCancelled = true;
      },
    });
    this.resolve(new Response(status === 204 ? null : stream, { status, headers }));
  }

  answerWith(response: Response): void {
    this.resolve(response);
  }

  refuse(error: unknown): void {
    this.reject(error);
  }

  send(text: string): void {
    this.body.enqueue(new TextEncoder().encode(text));
  }

  end(): void {
    this.body.close();
  }

  break(): void {
    this.body.error(new Error("connection reset"));
  }
}

/** A channel on a manual clock, with a server the test plays and everything the channel says kept. */
class Harness {
  readonly time = new ManualTime();
  readonly attempts: Attempt[] = [];
  readonly events: ServerEvent[] = [];
  readonly problems: ApiError[] = [];
  readonly states: string[] = [];
  readonly channel: EventChannel;

  constructor(options: Partial<EventChannelOptions> = {}) {
    this.channel = new EventChannel({
      open: (init) => {
        const attempt = new Attempt(init);
        this.attempts.push(attempt);
        return attempt.response;
      },
      onProblem: (error) => this.problems.push(error),
      now: this.time.now,
      schedule: this.time.schedule,
      random: () => 0.5,
      ...options,
    });
    this.channel.onEvent((event) => this.events.push(event));
    this.channel.subscribe(() => this.states.push(this.channel.getSnapshot().state));
  }

  get attempt(): Attempt {
    const last = this.attempts.at(-1);
    if (!last) throw new Error("open was not called");
    return last;
  }

  get snapshot() {
    return this.channel.getSnapshot();
  }

  get data(): string[] {
    return this.events.map((event) => event.data);
  }

  /** Lets every pending promise and stream read run. */
  async settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  async connect(): Promise<this> {
    this.channel.connect();
    this.attempt.answer();
    await this.settle();
    return this;
  }

  async send(text: string): Promise<void> {
    this.attempt.send(text);
    await this.settle();
  }

  /** Waits out the pending retry and answers the new attempt. */
  async reconnect(): Promise<void> {
    this.time.advance(3_600_000);
    this.attempt.answer();
    await this.settle();
  }

  async drop(): Promise<void> {
    this.attempt.end();
    await this.settle();
  }
}

describe("EventChannel", () => {
  it("starts idle", () => {
    const { snapshot, attempts } = new Harness();

    expect(snapshot).toEqual({ state: "idle", lastEventId: null, mayHaveGap: false, retryAt: null, error: null });
    expect(attempts).toHaveLength(0);
  });

  it("opens with the headers, signal and redirect of a stream request", async () => {
    const harness = await new Harness().connect();

    expect(harness.attempt.init.headers).toEqual({ Accept: "text/event-stream" });
    expect(harness.attempt.init.redirect).toBe("error");
    expect(harness.attempt.init.signal.aborted).toBe(false);
    expect(harness.states).toEqual(["connecting", "open"]);
  });

  it("does nothing on connect while connecting, open or retrying", async () => {
    const harness = new Harness();
    harness.channel.connect();
    harness.channel.connect();
    harness.attempt.answer();
    await harness.settle();
    harness.channel.connect();
    await harness.drop();
    harness.channel.connect();

    expect(harness.attempts).toHaveLength(1);
    expect(harness.snapshot.state).toBe("retrying");
  });

  it("delivers events in order", async () => {
    const harness = await new Harness().connect();

    await harness.send("data: a\n\ndata: b\n\n");

    expect(harness.data).toEqual(["a", "b"]);
  });

  it("keeps the same snapshot until something changes", async () => {
    const harness = await new Harness().connect();
    const before = harness.snapshot;

    await harness.send(": ping\n\ndata: a\n\n");

    expect(harness.snapshot).toBe(before);
    await harness.send("id: 1\n\n");
    expect(harness.snapshot).not.toBe(before);
    expect(harness.snapshot.lastEventId).toBe("1");
  });

  it("binds subscribe, getSnapshot and onEvent, and lets both listeners leave", async () => {
    const harness = new Harness();
    const { subscribe, getSnapshot, onEvent } = harness.channel;
    const seen: string[] = [];
    const leaveState = subscribe(() => seen.push(getSnapshot().state));
    const leaveEvent = onEvent((event) => seen.push(event.data));
    await harness.connect();
    await harness.send("data: a\n\n");
    leaveState();
    leaveEvent();
    await harness.send("data: b\n\n");
    harness.channel.close();

    expect(seen).toEqual(["connecting", "open", "a"]);
  });

  describe("close", () => {
    it.each(["idle", "closed", "failed"])("does nothing when %s", async (state) => {
      const harness = new Harness();
      if (state !== "idle") harness.channel.connect();
      if (state === "closed") harness.channel.close();
      if (state === "failed") harness.attempt.answer(404);
      await harness.settle();
      const before = harness.snapshot;

      harness.channel.close();

      expect(before.state).toBe(state);
      expect(harness.snapshot).toBe(before);
    });

    it("aborts a request in flight and ignores its late answer", async () => {
      const harness = new Harness();
      harness.channel.connect();

      harness.channel.close();
      harness.attempt.answer();
      await harness.settle();

      expect(harness.attempt.init.signal.aborted).toBe(true);
      expect(harness.attempt.isCancelled).toBe(true);
      expect(harness.states).toEqual(["connecting", "closed"]);
      expect(harness.time.pendingDelays).toEqual([]);
    });

    it("ignores a late rejection", async () => {
      const harness = new Harness();
      harness.channel.connect();
      harness.channel.close();

      harness.attempt.refuse(new Error("aborted"));
      await harness.settle();

      expect(harness.states).toEqual(["connecting", "closed"]);
      expect(harness.time.pendingDelays).toEqual([]);
    });

    it("ignores a late answer of an old connection once another is under way", async () => {
      const harness = new Harness();
      harness.channel.connect();
      const old = harness.attempt;
      harness.channel.close();
      harness.channel.connect();

      old.answer(404);
      await harness.settle();

      expect(harness.snapshot.state).toBe("connecting");
    });

    it("cancels the body during a read, with no retry", async () => {
      const harness = await new Harness().connect();

      harness.channel.close();
      await harness.settle();

      expect(harness.attempt.isCancelled).toBe(true);
      expect(harness.states).toEqual(["connecting", "open", "closed"]);
      expect(harness.time.pendingDelays).toEqual([]);
    });

    it("cancels a pending retry", async () => {
      const harness = await new Harness().connect();
      await harness.drop();

      harness.channel.close();
      harness.time.advance(60_000);

      expect(harness.time.pendingDelays).toEqual([]);
      expect(harness.attempts).toHaveLength(1);
      expect(harness.snapshot).toMatchObject({ state: "closed", retryAt: null, error: null });
    });

    it("does not retry even if the scheduler fails to cancel", async () => {
      const callbacks: (() => void)[] = [];
      const harness = await new Harness({
        schedule: (callback) => {
          callbacks.push(callback);
          return () => undefined;
        },
      }).connect();
      await harness.drop();
      harness.channel.close();

      for (const callback of callbacks) callback();

      expect(harness.attempts).toHaveLength(1);
    });

    it("delivers nothing more once a listener closes", async () => {
      const harness = await new Harness().connect();
      const second: string[] = [];
      harness.channel.onEvent(() => harness.channel.close());
      harness.channel.onEvent((event) => second.push(event.data));

      await harness.send("id: 1\ndata: a\n\nid: 2\ndata: b\n\n");

      expect(harness.data).toEqual(["a"]);
      expect(second).toEqual(["a"]);
      expect(harness.snapshot).toMatchObject({ state: "closed", lastEventId: "1" });
    });

    it("does not open when a subscriber closes on `connecting`", () => {
      const harness = new Harness();
      harness.channel.subscribe(() => harness.channel.close());

      harness.channel.connect();

      expect(harness.attempts).toHaveLength(0);
      expect(harness.snapshot.state).toBe("closed");
    });

    it("cancels the body when a subscriber closes on `open`", async () => {
      const harness = new Harness();
      harness.channel.subscribe(() => {
        if (harness.snapshot.state === "open") harness.channel.close();
      });

      await harness.connect();

      expect(harness.attempt.isCancelled).toBe(true);
      expect(harness.snapshot.state).toBe("closed");
    });

    it("cancels the retry when a subscriber closes on `retrying`", async () => {
      const harness = await new Harness().connect();
      harness.channel.subscribe(() => {
        if (harness.snapshot.state === "retrying") harness.channel.close();
      });

      await harness.drop();

      expect(harness.time.pendingDelays).toEqual([]);
      expect(harness.snapshot.state).toBe("closed");
    });
  });

  describe("answers", () => {
    it("closes on 204 without retrying", async () => {
      const harness = new Harness();
      harness.channel.connect();
      harness.attempt.answer(204);
      await harness.settle();

      expect(harness.snapshot).toMatchObject({ state: "closed", error: null });
      expect(harness.time.pendingDelays).toEqual([]);
    });

    it("accepts the content type with parameters, in any case", async () => {
      const harness = new Harness();
      harness.channel.connect();
      harness.attempt.answer(200, { "content-type": "Text/Event-Stream ; charset=utf-8" });
      await harness.settle();

      expect(harness.snapshot.state).toBe("open");
    });

    it.each(["application/json", "text/event-stream-x", ""])("fails on content type %j", async (type) => {
      const harness = new Harness();
      harness.channel.connect();
      harness.attempt.answer(200, { "content-type": type });
      await harness.settle();

      expect(harness.snapshot.state).toBe("failed");
      expect(harness.snapshot.error?.code).toBe("event_stream_rejected");
      expect(harness.attempt.isCancelled).toBe(true);
    });

    it.each([408, 425, 429, 500, 503])("retries a %i answer and cancels its body", async (status) => {
      const harness = new Harness();
      harness.channel.connect();
      harness.attempt.answer(status);
      await harness.settle();

      expect(harness.snapshot).toMatchObject({ state: "retrying", retryAt: 500 });
      expect(harness.snapshot.error?.status).toBe(status);
      expect(harness.attempt.isCancelled).toBe(true);
    });

    it.each([301, 400, 401, 403, 404])("fails on a %i answer and cancels its body", async (status) => {
      const harness = new Harness();
      harness.channel.connect();
      harness.attempt.answer(status);
      await harness.settle();

      expect(harness.snapshot.state).toBe("failed");
      expect(harness.snapshot.error?.status).toBe(status);
      expect(harness.attempt.isCancelled).toBe(true);
      expect(harness.time.pendingDelays).toEqual([]);
    });

    it.each([
      ["7", 7_000],
      ["Thu, 01 Jan 1970 00:00:09 GMT", 9_000],
      ["Wed, 31 Dec 1969 00:00:00 GMT", 500],
      ["soon", 500],
      ["999999999", 3_600_000],
    ])("waits at least Retry-After %j", async (header, delayMs) => {
      const harness = new Harness();
      harness.channel.connect();
      harness.attempt.answer(503, { "retry-after": header });
      await harness.settle();

      expect(harness.time.pendingDelays).toEqual([delayMs]);
      expect(harness.snapshot.retryAt).toBe(delayMs);
    });

    it("says which status refused the request, and how long the server asked to wait", async () => {
      const harness = new Harness();
      harness.channel.connect();
      harness.attempt.answer(503, { "retry-after": "7" });
      await harness.settle();

      expect(harness.snapshot.error).toMatchObject({
        status: 503,
        code: "http_503",
        message: "Request failed with status 503",
        retryAfterSeconds: 7,
      });
    });

    it("says why an answer that is no stream is refused", async () => {
      const harness = new Harness();
      harness.channel.connect();
      harness.attempt.answer(201, { "content-type": "text/html" });
      await harness.settle();

      expect(harness.snapshot).toMatchObject({ state: "failed", retryAt: null });
      expect(harness.snapshot.error).toMatchObject({
        status: 0,
        code: "event_stream_rejected",
        message: "The server did not answer with an event stream",
      });
      expect(harness.time.pendingDelays).toEqual([]);
    });

    it("classifies a rejected ApiError like a response", async () => {
      const harness = new Harness();
      harness.channel.connect();
      const busy = new ApiError({ status: 429, code: "slow_down", message: "Slow down", retryAfterSeconds: 4 });
      harness.attempt.refuse(busy);
      await harness.settle();

      expect(harness.snapshot).toMatchObject({ state: "retrying", retryAt: 4_000, error: busy });

      harness.time.advance(4_000);
      const denied = new ApiError({ status: 0, code: "credentials_unavailable", message: "No credential" });
      harness.attempt.refuse(denied);
      await harness.settle();

      expect(harness.snapshot).toMatchObject({ state: "failed", error: denied, retryAt: null });
    });

    it("takes any other rejection as a network failure", async () => {
      const harness = new Harness();
      harness.channel.connect();
      harness.attempt.refuse(new TypeError("fetch failed"));
      await harness.settle();

      expect(harness.snapshot.state).toBe("retrying");
      expect(harness.snapshot.error?.code).toBe("network_error");
    });

    it("takes an `open` that throws at once as a network failure", () => {
      const harness = new Harness({
        open: () => {
          throw new Error("boom");
        },
      });

      harness.channel.connect();

      expect(harness.snapshot.state).toBe("retrying");
    });

    it.each(["end", "break"] as const)("retries after the stream does %s", async (how) => {
      const harness = await new Harness().connect();

      harness.attempt[how]();
      await harness.settle();

      expect(harness.snapshot).toMatchObject({ state: "retrying", retryAt: 500 });
      expect(harness.snapshot.error?.code).toBe("network_error");
      harness.time.advance(500);
      expect(harness.attempts).toHaveLength(2);
      expect(harness.snapshot).toMatchObject({ state: "connecting", retryAt: null, error: null });
    });

    it("retries a stream answer without a body", async () => {
      const harness = new Harness();
      harness.channel.connect();
      harness.attempt.answerWith(new Response(null, { headers: { "content-type": "text/event-stream" } }));
      await harness.settle();

      expect(harness.snapshot.state).toBe("retrying");
    });

    it("retries a body that cannot be read", async () => {
      const harness = new Harness();
      harness.channel.connect();
      const response = new Response("x", { headers: { "content-type": "text/event-stream" } });
      response.body?.getReader();
      harness.attempt.answerWith(response);
      await harness.settle();

      expect(harness.snapshot.state).toBe("retrying");
    });
  });

  describe("waits", () => {
    it("backs off until an event arrives, not until the connection opens", async () => {
      const harness = await new Harness().connect();
      await harness.drop();
      harness.time.advance(500);
      harness.attempt.answer();
      await harness.settle();
      await harness.drop();

      expect(harness.time.pendingDelays).toEqual([1_000]);

      await harness.reconnect();
      await harness.send("data: a\n\n");
      await harness.drop();

      expect(harness.time.pendingDelays).toEqual([500]);
    });

    it("keeps the server's retry value as a minimum on later attempts", async () => {
      const harness = await new Harness().connect();
      await harness.send("retry: 5000\n");
      await harness.drop();
      expect(harness.time.pendingDelays).toEqual([5_000]);

      await harness.reconnect();
      await harness.drop();

      expect(harness.time.pendingDelays).toEqual([5_000]);
    });
  });

  describe("resuming", () => {
    it("sends Last-Event-ID, also after close and after failure", async () => {
      const harness = await new Harness().connect();
      await harness.send("id: a 1\ndata: x\n\n");
      await harness.drop();
      await harness.reconnect();
      expect(harness.attempt.init.headers["Last-Event-ID"]).toBe("a 1");

      harness.channel.close();
      harness.channel.connect();
      expect(harness.attempt.init.headers["Last-Event-ID"]).toBe("a 1");
      harness.attempt.answer(404);
      await harness.settle();
      harness.channel.connect();

      expect(harness.attempt.init.headers["Last-Event-ID"]).toBe("a 1");
      expect(harness.snapshot).toMatchObject({ state: "connecting", error: null, lastEventId: "a 1" });
    });

    it("keeps the id across a connection whose events carry none", async () => {
      const harness = await new Harness().connect();
      await harness.send("id: 1\ndata: x\n\n");
      await harness.drop();
      await harness.reconnect();
      await harness.send("data: y\n\n");

      expect(harness.snapshot.lastEventId).toBe("1");
    });

    it.each(["ñ", "a\tb", "\u007f"])("does not send the id %j, and reports a possible gap", async (id) => {
      const harness = await new Harness().connect();
      await harness.send(`id: ${id}\ndata: x\n\n`);
      await harness.drop();
      await harness.reconnect();

      expect(harness.attempt.init.headers).not.toHaveProperty("Last-Event-ID");
      expect(harness.snapshot.mayHaveGap).toBe(true);
    });

    it("does not bring back a gap acknowledged while the next attempt is being set", async () => {
      const time = new ManualTime();
      let whenAsked = () => {};
      const now = () => {
        whenAsked();
        return time.now();
      };
      const harness = await new Harness({ now }).connect();
      await harness.drop();
      await harness.reconnect();
      expect(harness.snapshot.mayHaveGap).toBe(true);

      whenAsked = () => harness.channel.acknowledgeGap();
      await harness.drop();

      expect(harness.snapshot).toMatchObject({ state: "retrying", mayHaveGap: false });
    });

    it("sets mayHaveGap only when reopening with nothing to resume from", async () => {
      const harness = new Harness();
      harness.channel.connect();
      harness.attempt.answer(503);
      await harness.settle();
      await harness.reconnect();
      expect(harness.snapshot.mayHaveGap).toBe(false);

      await harness.drop();
      expect(harness.snapshot.mayHaveGap).toBe(false);
      await harness.reconnect();

      expect(harness.snapshot.mayHaveGap).toBe(true);
      harness.channel.acknowledgeGap();
      expect(harness.snapshot.mayHaveGap).toBe(false);
      const before = harness.snapshot;
      harness.channel.acknowledgeGap();
      expect(harness.snapshot).toBe(before);
    });

    it("leaves mayHaveGap clear when it resumes from an id", async () => {
      const harness = await new Harness().connect();
      await harness.send("id: 1\ndata: x\n\n");
      await harness.drop();
      await harness.reconnect();

      expect(harness.snapshot.mayHaveGap).toBe(false);
    });
  });

  describe("repeated ids", () => {
    it("discards an event whose id was seen, without resetting the waits", async () => {
      const harness = await new Harness().connect();
      await harness.send("id: 1\ndata: a\n\n");
      await harness.drop();
      expect(harness.time.pendingDelays).toEqual([500]);
      await harness.reconnect();

      await harness.send("id: 1\ndata: again\n\n");
      await harness.drop();

      expect(harness.data).toEqual(["a"]);
      expect(harness.time.pendingDelays).toEqual([1_000]);
    });

    it("resumes from the last id the server sent, even one it repeated", async () => {
      const harness = await new Harness().connect();
      await harness.send("id: 1\ndata: a\n\nid: 2\ndata: b\n\nid: 1\ndata: a\n\n");

      expect(harness.data).toEqual(["a", "b"]);
      expect(harness.snapshot.lastEventId).toBe("1");
    });

    it("still remembers an id after close and connect", async () => {
      const harness = await new Harness().connect();
      await harness.send("id: 1\ndata: a\n\n");
      harness.channel.close();
      await harness.connect();

      await harness.send("id: 1\ndata: again\n\n");

      expect(harness.data).toEqual(["a"]);
    });

    it("never discards events without an id", async () => {
      const harness = await new Harness().connect();

      await harness.send("data: a\n\ndata: a\n\n");

      expect(harness.data).toEqual(["a", "a"]);
    });

    it("remembers the last 1000 ids only", async () => {
      const harness = await new Harness().connect();
      const many = Array.from({ length: 1_000 }, (_, index) => `id: ${index}\ndata: ${index}\n\n`).join("");
      await harness.send(many);
      await harness.send("id: 0\ndata: still known\n\n");
      expect(harness.events).toHaveLength(1_000);

      await harness.send("id: new\ndata: new\n\nid: 0\ndata: forgotten\n\n");

      expect(harness.data.slice(-2)).toEqual(["new", "forgotten"]);
    });
  });

  describe("problems", () => {
    it("reports a listener that throws and goes on", async () => {
      const harness = new Harness();
      const seen: string[] = [];
      harness.channel.onEvent(() => {
        throw new Error("bad listener");
      });
      harness.channel.onEvent((event) => seen.push(event.data));
      await harness.connect();

      await harness.send("data: a\n\ndata: b\n\n");

      expect(seen).toEqual(["a", "b"]);
      expect(harness.problems.map((problem) => problem.code)).toEqual(["event_rejected", "event_rejected"]);
      expect(harness.snapshot.state).toBe("open");
    });

    it("survives a subscriber that throws", async () => {
      const harness = new Harness();
      harness.channel.subscribe(() => {
        throw new Error("bad subscriber");
      });

      await harness.connect();
      await harness.send("data: a\n\n");

      expect(harness.data).toEqual(["a"]);
      expect(harness.problems[0]?.code).toBe("event_rejected");
    });

    it("never repeats in its report what a listener's error says, which may quote the event", async () => {
      const harness = new Harness();
      const thrown = new Error("cannot read card 4111");
      harness.channel.onEvent(() => {
        throw thrown;
      });

      await harness.connect();
      await harness.send("data: card 4111\n\n");

      expect(harness.problems).toHaveLength(1);
      expect(harness.problems[0]?.message).not.toContain("4111");
      expect(harness.problems[0]?.cause).toBe(thrown);
    });

    it("survives an onProblem that throws", async () => {
      const harness = new Harness({
        maxEventBytes: 10,
        onProblem: () => {
          throw new Error("bad reporter");
        },
      });
      harness.channel.onEvent(() => {
        throw new Error("bad listener");
      });
      await harness.connect();

      await harness.send("data: much too long\n\ndata: a\n\ndata: b\n\n");

      expect(harness.data).toEqual(["a", "b"]);
      expect(harness.snapshot.state).toBe("open");
    });

    it("reports an oversized event without its content and keeps the id", async () => {
      const harness = await new Harness({ maxEventBytes: 20 }).connect();

      await harness.send("id: 1\ndata: a\n\nid: 2\ndata: secret-secret-secret\n\ndata: b\n\n");

      expect(harness.data).toEqual(["a", "b"]);
      expect(harness.snapshot.lastEventId).toBe("1");
      expect(harness.problems).toHaveLength(1);
      expect(harness.problems[0]?.code).toBe("event_too_large");
      expect(harness.problems[0]?.message).not.toContain("secret");
    });

    it("limits an event to 1 MiB by default", async () => {
      const harness = await new Harness().connect();

      await harness.send(`data: ${"a".repeat(DEFAULT_MAX_EVENT_BYTES - 6)}\n\n`);
      await harness.send(`data: ${"a".repeat(DEFAULT_MAX_EVENT_BYTES - 5)}\n\n`);

      expect(DEFAULT_MAX_EVENT_BYTES).toBe(1024 * 1024);
      expect(harness.events).toHaveLength(1);
      expect(harness.problems).toHaveLength(1);
    });

    it.each([0, 1.5, Number.NaN])("refuses maxEventBytes %s", (maxEventBytes) => {
      expect(() => new Harness({ maxEventBytes })).toThrow(RangeError);
    });
  });

  it("works with the default clock and timer", async () => {
    let calls = 0;
    const channel = new EventChannel({
      open: () => {
        calls += 1;
        return Promise.resolve(new Response(null, { status: calls === 1 ? 503 : 204 }));
      },
      random: () => 0,
    });
    const before = Date.now();
    let retryAt: number | null = null;
    channel.subscribe(() => (retryAt ??= channel.getSnapshot().retryAt));

    channel.connect();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(retryAt).toBeGreaterThanOrEqual(before);
    expect(channel.getSnapshot().state).toBe("closed");
  });
});
