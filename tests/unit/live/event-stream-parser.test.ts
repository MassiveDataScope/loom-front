import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { EventStreamParser, type StreamRecord } from "../../../src/live/event-stream-parser";

/** Feeds a parser with text or bytes, and keeps everything it answers. */
class Feed {
  readonly records: StreamRecord[] = [];
  readonly parser: EventStreamParser;

  constructor(maxEventBytes = 1_000, lastEventId: string | null = null) {
    this.parser = new EventStreamParser({ maxEventBytes, lastEventId });
  }

  push(...chunks: (string | Uint8Array)[]): this {
    for (const chunk of chunks) {
      const bytes = typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk;
      this.records.push(...this.parser.push(bytes));
    }
    return this;
  }

  get events() {
    return this.records.flatMap((record) => (record.kind === "event" ? [record.event] : []));
  }

  get oversizedCount(): number {
    return this.records.filter((record) => record.kind === "oversized").length;
  }
}

describe("EventStreamParser", () => {
  it("reads an event with type, data and id", () => {
    const feed = new Feed().push("event: saved\nid: 7\ndata: hello\n\n");

    expect(feed.events).toEqual([{ type: "saved", data: "hello", id: "7" }]);
    expect(feed.parser.lastEventId).toBe("7");
  });

  it("names an event `message` when the server gives no name", () => {
    expect(new Feed().push("event:\ndata: a\n\n").events).toEqual([{ type: "message", data: "a" }]);
  });

  it.each(["\n", "\r", "\r\n"])("ends lines with %j", (end) => {
    const feed = new Feed().push(`data: a${end}data: b${end}${end}data: c${end}${end}`);

    expect(feed.events.map((event) => event.data)).toEqual(["a\nb", "c"]);
  });

  it("takes a CRLF split between two chunks as one ending", () => {
    const feed = new Feed().push("data: a\r", "\ndata: b\r", "\n\r", "\n");

    expect(feed.events.map((event) => event.data)).toEqual(["a\nb"]);
  });

  it("does not delay an event ended by a lone CR", () => {
    expect(new Feed().push("data: a\r\r").events).toHaveLength(1);
  });

  it("ignores comments and unknown fields, and removes one space after the colon", () => {
    const feed = new Feed().push(": hi\nfoo: x\ndata:  two\ndata:none\ndata\n\n");

    expect(feed.events.map((event) => event.data)).toEqual([" two\nnone\n"]);
  });

  it("dispatches an empty data line, and no event without a data line", () => {
    const feed = new Feed().push("event: x\n\n", "data\n\n", "\n\n");

    expect(feed.events).toEqual([{ type: "message", data: "" }]);
  });

  it("does not carry the type of a block without data into the next", () => {
    expect(new Feed().push("event: x\n\ndata: a\n\n").events).toEqual([{ type: "message", data: "a" }]);
  });

  it("discards an unfinished event, and its id", () => {
    const feed = new Feed().push("id: 1\ndata: a\n");

    expect(feed.records).toEqual([]);
    expect(feed.parser.lastEventId).toBeNull();
  });

  it("updates the last event id from a block without data", () => {
    const feed = new Feed().push("id: 5\n\n");

    expect(feed.records).toEqual([{ kind: "id", lastEventId: "5" }]);
    expect(feed.parser.lastEventId).toBe("5");
  });

  it("gives an event an id only when its own block carried one", () => {
    const feed = new Feed().push("id: 1\ndata: a\n\ndata: b\n\n");

    expect(feed.events[1]).toEqual({ type: "message", data: "b" });
    expect(feed.records[1]).toMatchObject({ lastEventId: "1" });
  });

  it("clears the last event id with an empty id", () => {
    const feed = new Feed(1_000, "9").push("id:\ndata: a\n\n");

    expect(feed.events).toEqual([{ type: "message", data: "a" }]);
    expect(feed.parser.lastEventId).toBeNull();
  });

  it("ignores an id containing NUL", () => {
    const feed = new Feed(1_000, "9").push("id: a\0b\ndata: a\n\n");

    expect(feed.events).toEqual([{ type: "message", data: "a" }]);
    expect(feed.parser.lastEventId).toBe("9");
  });

  it("starts with the last event id it is given", () => {
    expect(new Feed(1_000, "3").push("data: a\n\n").records[0]).toMatchObject({ lastEventId: "3" });
  });

  it("reports retry values made of digits only, as soon as the line ends", () => {
    const feed = new Feed().push("retry: 1500\nretry: -1\nretry: 1.5\nretry:\nretry: 2s\n");

    expect(feed.records).toEqual([{ kind: "retry", delayMs: 1_500 }]);
  });

  it("ignores one leading BOM, even split between chunks", () => {
    const bytes = new TextEncoder().encode("\uFEFFdata: a\n\n");

    const feed = new Feed(7).push(bytes.subarray(0, 1), bytes.subarray(1, 2), bytes.subarray(2));

    expect(feed.events.map((event) => event.data)).toEqual(["a"]);
    expect(feed.oversizedCount).toBe(0);
  });

  it("ignores only the first BOM", () => {
    expect(new Feed().push("\uFEFF\uFEFFdata: a\n\n").events).toEqual([]);
    expect(new Feed().push("data: a\n\n\uFEFFdata: b\n\ndata: \uFEFFc\n\n").events.map((e) => e.data)).toEqual([
      "a",
      "\uFEFFc",
    ]);
  });

  it("keeps bytes that only start like a BOM", () => {
    const feed = new Feed().push(new Uint8Array([0xef]), "\ndata: a\n\n");

    expect(feed.events.map((event) => event.data)).toEqual(["a"]);
  });

  it("decodes UTF-8 characters split between chunks", () => {
    const bytes = new TextEncoder().encode("data: ñ€🙂\n\n");
    const feed = new Feed();
    for (const byte of bytes) feed.push(new Uint8Array([byte]));

    expect(feed.events.map((event) => event.data)).toEqual(["ñ€🙂"]);
  });

  it("does not keep a view of the caller's chunk", () => {
    const chunk = new TextEncoder().encode("data: a");
    const feed = new Feed().push(chunk);
    chunk.fill(0x78);

    expect(feed.push("\n\n").events.map((event) => event.data)).toEqual(["a"]);
  });

  describe("size limit", () => {
    it("accepts a block of exactly the limit, not counting line endings", () => {
      expect(new Feed(14).push("data: a\r\ndata: b\r\n\r\n").events).toHaveLength(1);
    });

    it("counts bytes, not characters", () => {
      expect(new Feed(8).push("data: ñ\n\n").events).toHaveLength(1);
      expect(new Feed(7).push("data: ñ\n\n").oversizedCount).toBe(1);
    });

    it("drops the block, reports it once and goes on with the next event", () => {
      const feed = new Feed(10, "1").push("id: 2\ndata: toolong\nretry: 5\ndata: more\n\ndata: ok\n\n");

      expect(feed.records).toEqual([
        { kind: "oversized" },
        { kind: "event", event: { type: "message", data: "ok" }, lastEventId: "1" },
      ]);
    });

    it("reports a line that never ends before it ends, and keeps none of it", () => {
      const feed = new Feed(64);
      for (let count = 0; count < 1_000; count += 1) feed.push("x".repeat(100));

      expect(feed.records).toEqual([{ kind: "oversized" }]);
      expect(feed.push("\ndata: no\n\ndata: yes\n\n").events.map((event) => event.data)).toEqual(["yes"]);
    });

    it("does not add up comment lines", () => {
      const feed = new Feed(10).push(": ping\n".repeat(20), "data: a\n\n");

      expect(feed.events).toHaveLength(1);
      expect(feed.oversizedCount).toBe(0);
    });

    it.each([
      ["whole", [`:${"x".repeat(50)}\n`]],
      ["cut in parts", [":", "x".repeat(50), "x".repeat(50), "\n"]],
    ])("does not charge the event for a comment line longer than the limit: %s", (_, comment) => {
      const feed = new Feed(10).push("id: 1\n", ...comment, "data:\n\n");

      expect(feed.events).toEqual([{ type: "message", data: "", id: "1" }]);
      expect(feed.oversizedCount).toBe(0);
    });

    it("starts each block from zero", () => {
      expect(new Feed(10).push("data: a\n\n".repeat(5)).events).toHaveLength(5);
    });

    it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])("refuses a limit of %s", (limit) => {
      expect(() => new EventStreamParser({ maxEventBytes: limit })).toThrow(RangeError);
    });
  });

  it("gives the same records however the bytes are cut", () => {
    const line = fc.constantFrom(
      "data: a",
      "data: ñ🙂",
      "data",
      "id: 1",
      "id:",
      "event: e",
      "retry: 20",
      ": c",
      "data: a rather long line that passes the limit",
      "",
    );
    const text = fc
      .tuple(fc.boolean(), fc.array(fc.tuple(line, fc.constantFrom("\n", "\r", "\r\n"))))
      .map(([hasBom, lines]) => (hasBom ? "\uFEFF" : "") + lines.flat().join(""));

    fc.assert(
      fc.property(text, fc.array(fc.nat(400)), (stream, cuts) => {
        const bytes = new TextEncoder().encode(stream);
        const points = [0, ...cuts.map((cut) => cut % (bytes.length + 1)).sort((a, b) => a - b), bytes.length];
        const pieces = points.slice(1).map((end, index) => bytes.subarray(points[index], end));

        const whole = new Feed(30).push(bytes);
        const cut = new Feed(30).push(...pieces);

        expect(cut.records).toEqual(whole.records);
        expect(cut.parser.lastEventId).toBe(whole.parser.lastEventId);
      }),
      { numRuns: 500 },
    );
  });
});
