import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../src/core";
import { LoomClient } from "../../../src/http";
import { EventChannel, type OpenEventStream } from "../../../src/live/event-channel";
import { Session } from "../../../src/session";
import { MemorySessionGateway } from "../../../src/testing";
import type { Paths } from "../http/paths";
import { ManualTime } from "../../support/manual-time";

const ACCOUNT = { id: "u-1", name: "Ada", roles: [] };

/** An event server behind a cookie session, whose streams end as `fetch` ends them: with the signal's reason. */
class StreamServer {
  readonly requests: Request[] = [];
  /** How many of the next requests are refused. */
  refusals = 0;
  private body!: ReadableStreamDefaultController<Uint8Array>;

  readonly fetch = async (request: Request): Promise<Response> => {
    this.requests.push(request);
    if (this.refusals > 0) {
      this.refusals--;
      return new Response(null, { status: 401 });
    }
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.body = controller;
        request.signal.addEventListener("abort", () => controller.error(request.signal.reason), { once: true });
      },
    });
    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  };

  send(text: string): void {
    this.body.enqueue(new TextEncoder().encode(text));
  }

  end(): void {
    this.body.close();
  }
}

describe("EventChannel over a LoomClient with a session", () => {
  const settled = () => new Promise((resolve) => setTimeout(resolve, 10));

  async function connected({ isBound = false } = {}) {
    const gateway = new MemorySessionGateway({ account: ACCOUNT });
    const session = new Session({ gateway });
    await session.start();
    const server = new StreamServer();
    const client = new LoomClient<Paths>({ baseUrl: "http://api.test", session, fetch: server.fetch });
    const time = new ManualTime();
    let opened = 0;
    const events: string[] = [];
    const channel = new EventChannel({
      open: async (init) => {
        opened++;
        const { response } = await client.api.GET("/readings/events", { ...init, parseAs: "stream" });
        return response;
      },
      now: time.now,
      schedule: time.schedule,
      random: () => 0.5,
      ...(isBound && { signal: session.signal }),
    });
    channel.onEvent((event) => events.push(event.data));
    channel.connect();
    await settled();
    return { gateway, session, server, time, channel, events, opened: () => opened };
  }

  it("renews a stream refused with 401, comes back and resumes after the last event", async () => {
    const { gateway, server, time, channel, events } = await connected();
    server.send("id: 7\ndata: one\n\n");
    await settled();
    server.refusals = 1;
    server.end();
    await settled();
    time.advance(30_000);
    await settled();
    server.send("id: 8\ndata: two\n\n");
    await settled();
    expect(channel.getSnapshot()).toMatchObject({ state: "open", lastEventId: "8", mayHaveGap: false });
    expect(events).toEqual(["one", "two"]);
    expect(gateway.renewals).toBe(1);
    expect(server.requests.map((request) => request.headers.get("last-event-id"))).toEqual([null, "7", "7"]);
  });

  it("fails as soon as the session ends and makes no further attempt", async () => {
    const { session, server, time, channel, opened } = await connected();
    await session.signOut();
    await settled();
    expect(channel.getSnapshot()).toMatchObject({ state: "failed", retryAt: null });
    expect(channel.getSnapshot().error).toMatchObject({ code: "session_ended" });
    time.advance(3_600_000);
    await settled();
    expect(opened()).toBe(1);
    expect(server.requests).toHaveLength(1);
  });

  it("fails without sending when the session ends while it waits to try again", async () => {
    const { session, server, time, channel } = await connected();
    server.end();
    await settled();
    expect(channel.getSnapshot().state).toBe("retrying");
    await session.signOut();
    time.advance(30_000);
    await settled();
    expect(channel.getSnapshot()).toMatchObject({ state: "failed", error: { code: "session_ended" } });
    time.advance(3_600_000);
    await settled();
    expect(server.requests).toHaveLength(1);
  });

  it("never reconnects under the next session when bound to the one that ended", async () => {
    const { gateway, session, server, time, channel } = await connected({ isBound: true });
    server.send("id: 7\ndata: one\n\n");
    server.end();
    await settled();
    await session.signOut();
    gateway.signIn(ACCOUNT);
    await session.start();
    expect(session.getSnapshot().state).toBe("open");
    time.advance(3_600_000);
    channel.connect();
    await settled();
    expect(channel.getSnapshot()).toMatchObject({ state: "failed", error: { code: "session_ended" } });
    expect(server.requests).toHaveLength(1);
  });

  it("fails when the renewal of its stream is refused", async () => {
    const { gateway, server, time, channel } = await connected();
    gateway.expire();
    server.refusals = 1;
    server.end();
    await settled();
    time.advance(30_000);
    await settled();
    expect(channel.getSnapshot()).toMatchObject({ state: "failed", error: { code: "session_ended" } });
  });
});

describe("EventChannel bound to a signal", () => {
  const settled = () => new Promise((resolve) => setTimeout(resolve, 10));

  function bound(open: OpenEventStream = () => new Promise(() => undefined), controller = new AbortController()) {
    const time = new ManualTime();
    const opened = vi.fn(open);
    const channel = new EventChannel({
      open: opened,
      signal: controller.signal,
      now: time.now,
      schedule: time.schedule,
    });
    const states: string[] = [];
    channel.subscribe(() => states.push(channel.getSnapshot().state));
    return { channel, controller, time, states, opened };
  }

  const end = (controller: AbortController) => controller.abort(ApiError.fromSessionEnd());

  function expectStopped(channel: EventChannel, controller: AbortController) {
    expect(channel.getSnapshot()).toMatchObject({ state: "failed", retryAt: null });
    expect(channel.getSnapshot().error).toBe(controller.signal.reason);
  }

  it("fails while idle, and connecting afterwards does nothing", () => {
    const { channel, controller, states, opened } = bound();
    end(controller);
    expectStopped(channel, controller);
    channel.connect();
    channel.close();
    expect(states).toEqual(["failed"]);
    expect(opened).not.toHaveBeenCalled();
  });

  it("cancels the request while connecting", () => {
    const { channel, controller, opened } = bound();
    channel.connect();
    end(controller);
    expectStopped(channel, controller);
    expect(opened.mock.calls[0]?.[0].signal.aborted).toBe(true);
  });

  it("cancels the stream while open", async () => {
    let isCancelled = false;
    const body = new ReadableStream<Uint8Array>({ cancel: () => void (isCancelled = true) });
    const { channel, controller } = bound(async () => {
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    });
    channel.connect();
    await settled();
    expect(channel.getSnapshot().state).toBe("open");
    end(controller);
    await settled();
    expectStopped(channel, controller);
    expect(isCancelled).toBe(true);
  });

  it("cancels the timer while retrying", async () => {
    const { channel, controller, time, opened } = bound(async () => new Response(null, { status: 503 }));
    channel.connect();
    await settled();
    expect(time.pendingDelays).toHaveLength(1);
    end(controller);
    expectStopped(channel, controller);
    expect(time.pendingDelays).toEqual([]);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("is failed from the start when the signal had already aborted", () => {
    const controller = new AbortController();
    end(controller);
    const { channel, opened } = bound(undefined, controller);
    channel.connect();
    expectStopped(channel, controller);
    expect(opened).not.toHaveBeenCalled();
  });

  it("says session_ended when the reason is not an ApiError", () => {
    const { channel, controller, states } = bound();
    controller.abort();
    channel.connect();
    expect(channel.getSnapshot()).toMatchObject({ state: "failed", error: { code: "session_ended" } });
    expect(states).toEqual(["failed"]);
  });

  it("stops listening once closed or failed, and listens again on connect", () => {
    const controller = new AbortController();
    const listeners = new Set<unknown>();
    vi.spyOn(controller.signal, "addEventListener").mockImplementation((_type, listener) => {
      listeners.add(listener);
    });
    vi.spyOn(controller.signal, "removeEventListener").mockImplementation((_type, listener) => {
      listeners.delete(listener);
    });
    const { channel } = bound(undefined, controller);
    expect(listeners.size).toBe(1);
    channel.connect();
    channel.close();
    expect(listeners.size).toBe(0);
    channel.connect();
    expect(listeners.size).toBe(1);
  });
});
