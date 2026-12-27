import { describe, expect, it } from "vitest";
import { EventStreamParser } from "../../../src/live/event-stream-parser";
import { EventChannel } from "../../../src/live/event-channel";
import type { ServerEvent } from "../../../src/live/server-event";
import { MemoryEventStream, type MemoryEventStreamOptions } from "../../../src/testing/event-stream-doubles";
import { ManualTime } from "../../support/manual-time";

/** One connection opened on a server, with its body read on demand. */
class Client {
  private readonly parser = new EventStreamParser({ maxEventBytes: 1_024 });
  private readonly decoder = new TextDecoder();

  private constructor(
    readonly response: Response,
    private readonly reader: ReadableStreamDefaultReader<Uint8Array>,
    readonly abort: AbortController,
  ) {}

  static async open(server: MemoryEventStream, lastEventId?: string): Promise<Client> {
    const abort = new AbortController();
    const headers: Record<string, string> = { Accept: "text/event-stream" };
    if (lastEventId !== undefined) headers["Last-Event-ID"] = lastEventId;
    const response = await server.open({ headers, signal: abort.signal, redirect: "error" });
    return new Client(response, response.body!.getReader(), abort);
  }

  async text(): Promise<string> {
    const { value } = await this.reader.read();
    return this.decoder.decode(value);
  }

  async events(count: number): Promise<ServerEvent[]> {
    const events: ServerEvent[] = [];
    while (events.length < count) {
      const { value, done } = await this.reader.read();
      if (done) break;
      for (const record of this.parser.push(value)) if (record.kind === "event") events.push(record.event);
    }
    return events;
  }

  read(): Promise<ReadableStreamReadResult<Uint8Array>> {
    return this.reader.read();
  }

  cancel(): Promise<void> {
    return this.reader.cancel();
  }
}

/** A server that has emitted three events to nobody. */
class Seeded extends MemoryEventStream {
  constructor(options?: MemoryEventStreamOptions) {
    super(options);
    for (const id of ["1", "2", "3"]) this.emit({ id, data: `event ${id}` });
  }
}

describe("MemoryEventStream", () => {
  const dataOf = (events: readonly ServerEvent[]) => events.map((event) => event.data);

  it("answers an event stream, with open detached from it", async () => {
    const { open } = new MemoryEventStream();
    const response = await open({ headers: {}, signal: new AbortController().signal, redirect: "error" });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream");
  });

  it("frames an event with its id, type and data", async () => {
    const server = new MemoryEventStream();
    const client = await Client.open(server);
    server.emit({ type: "job", data: "done", id: "7" });
    await expect(client.text()).resolves.toBe("id: 7\nevent: job\ndata: done\n\n");
  });

  it("sends each line of the data as a data line, whatever ends it", async () => {
    const server = new MemoryEventStream();
    const client = await Client.open(server);
    server.emit({ data: "a\r\nb\rc\nd" });
    await expect(client.text()).resolves.toBe("data: a\ndata: b\ndata: c\ndata: d\n\n");
  });

  it("keeps the leading space of a value and sends empty data", async () => {
    const server = new MemoryEventStream();
    const client = await Client.open(server);
    server.emit({ data: " padded" });
    server.emit({ data: "" });
    expect(dataOf(await client.events(2))).toEqual([" padded", ""]);
  });

  it.each([
    { id: "a\nb", data: "x" },
    { id: "a\rb", data: "x" },
    { id: "a\0b", data: "x" },
    { type: "a\nb", data: "x" },
    { type: "a\rb", data: "x" },
  ])("refuses %j and keeps nothing of it", async (event) => {
    const server = new MemoryEventStream();
    expect(() => server.emit(event)).toThrow(RangeError);
    const client = await Client.open(server, "unknown");
    server.emit({ data: "next" });
    expect(dataOf(await client.events(1))).toEqual(["next"]);
  });

  it("gives a client without Last-Event-ID only the new events", async () => {
    const server = new Seeded();
    const client = await Client.open(server);
    server.emit({ data: "new" });
    expect(dataOf(await client.events(1))).toEqual(["new"]);
  });

  it("replays the events after the Last-Event-ID", async () => {
    const client = await Client.open(new Seeded(), "1");
    expect(dataOf(await client.events(2))).toEqual(["event 2", "event 3"]);
  });

  it("replays everything it kept for an unknown id", async () => {
    const client = await Client.open(new Seeded(), "99");
    expect(dataOf(await client.events(3))).toEqual(["event 1", "event 2", "event 3"]);
  });

  it("never replays when it cannot resume", async () => {
    const server = new Seeded({ canResume: false });
    const client = await Client.open(server, "1");
    server.emit({ data: "new" });
    expect(dataOf(await client.events(1))).toEqual(["new"]);
  });

  it("ends the previous body when a client opens again", async () => {
    const server = new MemoryEventStream();
    const first = await Client.open(server);
    const second = await Client.open(server);
    await expect(first.read()).resolves.toMatchObject({ done: true });
    // The signal of an old connection no longer touches the new one.
    first.abort.abort();
    server.emit({ data: "x" });
    expect(dataOf(await second.events(1))).toEqual(["x"]);
  });

  it("errors the body with the abort reason and frees the connection", async () => {
    const server = new MemoryEventStream();
    const client = await Client.open(server);
    const reason = new Error("enough");
    client.abort.abort(reason);
    await expect(client.read()).rejects.toBe(reason);
    expect(() => server.emit({ data: "x" })).not.toThrow();
  });

  it("rejects when the signal aborted before opening", async () => {
    const server = new MemoryEventStream();
    const signal = AbortSignal.abort();
    await expect(server.open({ headers: {}, signal, redirect: "error" })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(server.requests).toEqual([]);
  });

  it("frees the connection a client cancels", async () => {
    const server = new MemoryEventStream();
    const client = await Client.open(server);
    await client.cancel();
    expect(() => server.emit({ data: "x" })).not.toThrow();
    expect(() => server.disconnect()).not.toThrow();
  });

  it("breaks the current connection on disconnect", async () => {
    const server = new MemoryEventStream();
    const client = await Client.open(server);
    server.disconnect();
    await expect(client.read()).rejects.toThrow(TypeError);
  });

  it("is unreachable while offline", async () => {
    const server = new MemoryEventStream();
    const client = await Client.open(server);
    server.goOffline();
    await expect(client.read()).rejects.toThrow(TypeError);
    await expect(Client.open(server)).rejects.toThrow(TypeError);
    server.goOnline();
    await expect(Client.open(server)).resolves.toBeDefined();
    expect(server.requests).toHaveLength(2);
  });

  it("refuses with the status and headers until it accepts", async () => {
    const server = new MemoryEventStream();
    server.refuse(503, { "Retry-After": "5" });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await server.open({ headers: {}, signal: new AbortController().signal, redirect: "error" });
      expect(response.status).toBe(503);
      expect(response.headers.get("retry-after")).toBe("5");
    }
    server.accept();
    await expect(Client.open(server)).resolves.toMatchObject({ response: { status: 200 } });
  });

  it("lists the requests it received, in order", async () => {
    const server = new MemoryEventStream();
    await Client.open(server);
    await Client.open(server, "4");
    expect(server.requests.map((request) => request.lastEventId)).toEqual([null, "4"]);
    expect(server.requests[0]?.headers.get("accept")).toBe("text/event-stream");
  });

  it("lets an EventChannel resume what it missed while disconnected", async () => {
    const server = new MemoryEventStream();
    const time = new ManualTime();
    const channel = new EventChannel({ open: server.open, now: time.now, schedule: time.schedule });
    const received: ServerEvent[] = [];
    channel.onEvent((event) => received.push(event));
    channel.connect();
    await expect.poll(() => channel.getSnapshot().state).toBe("open");
    server.emit({ id: "1", data: "first" });
    await expect.poll(() => received.length).toBe(1);
    server.disconnect();
    await expect.poll(() => channel.getSnapshot().state).toBe("retrying");
    server.emit({ id: "2", data: "missed" });
    time.advance(60_000);
    await expect.poll(() => dataOf(received)).toEqual(["first", "missed"]);
    channel.close();
  });
});
