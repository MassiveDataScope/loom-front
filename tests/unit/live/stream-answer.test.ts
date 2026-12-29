import { describe, expect, it } from "vitest";
import { StreamAnswer } from "../../../src/live/stream-answer";

function answer(status: number, headers: Record<string, string> = { "content-type": "text/event-stream" }) {
  return new StreamAnswer(new Response(status === 204 ? null : "x", { status, headers }));
}

describe("StreamAnswer", () => {
  it.each(["text/event-stream", "Text/Event-Stream ; charset=utf-8"])("is a stream with type %j", (type) => {
    expect(answer(200, { "content-type": type }).isStream).toBe(true);
  });

  it.each([
    [204, "text/event-stream"],
    [503, "text/event-stream"],
    [200, "application/json"],
    [200, "text/event-stream-x"],
  ])("is no stream with status %i and type %j", (status, type) => {
    expect(answer(status, { "content-type": type }).isStream).toBe(false);
  });

  it("asks to close on 204", () => {
    expect(answer(204).refusal(() => 0)).toEqual({ kind: "close" });
  });

  it("rejects a successful answer that is no stream", () => {
    expect(answer(200, {}).refusal(() => 0)).toMatchObject({
      kind: "reject",
      error: {
        status: 0,
        code: "event_stream_rejected",
        message: "The server did not answer with an event stream",
      },
    });
  });

  it("is a failure for any other status, with the wait asked by Retry-After", () => {
    const headers = { "retry-after": "Thu, 01 Jan 1970 00:00:09 GMT" };

    expect(answer(503, headers).refusal(() => 2_000)).toMatchObject({
      kind: "failure",
      error: { status: 503, code: "http_503", message: "Request failed with status 503", retryAfterSeconds: 7 },
    });
  });

  it("hands over its body", () => {
    const response = new Response("x");

    expect(new StreamAnswer(response).body).toBe(response.body);
  });

  it("cancels its body when discarded, even a locked one", async () => {
    let isCancelled = false;
    const body = new ReadableStream({
      cancel: () => {
        isCancelled = true;
      },
    });
    new StreamAnswer(new Response(body)).discard();
    const locked = new Response("x");
    locked.body?.getReader();
    new StreamAnswer(locked).discard();
    new StreamAnswer(new Response(null)).discard();
    await Promise.resolve();

    expect(isCancelled).toBe(true);
  });
});
