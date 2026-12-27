import { once } from "node:events";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll } from "vitest";
import { MemoryEventStream } from "../../src/testing/event-stream-doubles";
import {
  describeEventStreamContract,
  type EventStreamHarness,
  type EventStreamScenario,
} from "../../src/testing/vitest/event-stream.contract";

/** A real server on this machine, and a plain `fetch` as the `open` that reaches it. */
class LocalEventServer {
  private readonly server: Server = createServer((request, response) => this.answer(request, response));
  private scenario: EventStreamScenario = {};
  private received: { readonly headers: Headers }[] = [];
  private stream: ServerResponse | null = null;
  private url = "";
  private deadUrl = "";

  async start(): Promise<void> {
    // A port that has just been closed: nothing listens on it.
    const closed = createServer();
    this.deadUrl = await this.listen(closed);
    closed.close();
    await once(closed, "close");
    this.url = await this.listen(this.server);
  }

  stop(): void {
    this.server.closeAllConnections();
    this.server.close();
  }

  harness(scenario: EventStreamScenario): EventStreamHarness {
    this.scenario = scenario;
    this.received = [];
    this.stream = null;
    const url = scenario.isOffline ? this.deadUrl : this.url;
    return {
      open: (init) => fetch(url, init),
      send: (data) => void this.stream?.write(`data: ${data}\n\n`),
      requests: () => this.received,
    };
  }

  private async listen(server: Server): Promise<string> {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/events`;
  }

  private answer(request: IncomingMessage, response: ServerResponse): void {
    this.received.push({ headers: new Headers(request.headers as Record<string, string>) });
    const { refuseWith } = this.scenario;
    if (refuseWith !== undefined) return void response.writeHead(refuseWith).end();
    this.stream = response;
    response.writeHead(200, { "Content-Type": "text/event-stream" });
    response.flushHeaders();
  }
}

const local = new LocalEventServer();
beforeAll(() => local.start());
afterAll(() => local.stop());

describeEventStreamContract("MemoryEventStream", (scenario) => {
  const server = new MemoryEventStream();
  if (scenario.refuseWith !== undefined) server.refuse(scenario.refuseWith);
  if (scenario.isOffline) server.goOffline();
  return { open: server.open, send: (data) => server.emit({ data }), requests: () => server.requests };
});

describeEventStreamContract("fetch", (scenario) => local.harness(scenario));
