import { MemoryEventStream } from "../../../src/testing/event-stream-doubles";
import { describeEventStreamContract } from "../../../src/testing/vitest/event-stream.contract";
import type { OpenEventStream } from "../../../src/live/event-channel";

type OpenInit = Parameters<OpenEventStream>[0];

const STREAM = { headers: { "Content-Type": "text/event-stream" } };

/** Hands over the body only once the server has ended it, as a proxy that buffers does. */
class BufferingStream extends MemoryEventStream {
  override async open(init: OpenInit): Promise<Response> {
    const response = await super.open(init);
    const { body, status, headers } = response;
    if (!body) return response;
    const buffered = new ReadableStream<Uint8Array>({
      start: async (controller) => {
        controller.enqueue(new Uint8Array(await new Response(body).arrayBuffer()));
        controller.close();
      },
    });
    return new Response(buffered, { status, headers });
  }
}

/** Sends its own headers only, losing the id to resume from. */
class DroppedHeaderStream extends MemoryEventStream {
  override open(init: OpenInit): Promise<Response> {
    const headers = { ...init.headers };
    delete headers["Last-Event-ID"];
    return super.open({ ...init, headers });
  }
}

/** Always says where to resume from, even with nothing to resume. */
class InventedIdStream extends MemoryEventStream {
  override open(init: OpenInit): Promise<Response> {
    return super.open({ ...init, headers: { "Last-Event-ID": "0", ...init.headers } });
  }
}

/** Loses the status of a refusal. */
class LostStatusStream extends MemoryEventStream {
  override async open(init: OpenInit): Promise<Response> {
    const response = await super.open(init);
    if (!response.ok) throw new Error("the request failed");
    return response;
  }
}

/** Takes an unreachable server for an empty stream. */
class SwallowedOfflineStream extends MemoryEventStream {
  override open(init: OpenInit): Promise<Response> {
    return super.open(init).catch(() => new Response("", STREAM));
  }
}

/** Does not hand the signal to the request. */
class IgnoredAbortStream extends MemoryEventStream {
  override open(init: OpenInit): Promise<Response> {
    return super.open({ ...init, signal: new AbortController().signal });
  }
}

for (const Variant of [
  BufferingStream,
  DroppedHeaderStream,
  InventedIdStream,
  LostStatusStream,
  SwallowedOfflineStream,
  IgnoredAbortStream,
])
  describeEventStreamContract(Variant.name, (scenario) => {
    const server = new Variant();
    if (scenario.refuseWith !== undefined) server.refuse(scenario.refuseWith);
    if (scenario.isOffline) server.goOffline();
    return { open: server.open, send: (data) => server.emit({ data }), requests: () => server.requests };
  });
