import { describe, expect, it, onTestFinished } from "vitest";
import type { OpenEventStream } from "../../live/index.js";

/** What the server does in a case. Unless it says otherwise, it serves the stream. */
export interface EventStreamScenario {
  /** When set, it answers every request with this status and no stream. */
  readonly refuseWith?: number;
  /** When true, nothing can reach it: a port with nothing listening, or a `fetch` that fails. */
  readonly isOffline?: boolean;
}

/** An `open` under test, and the server it talks to, which the tester controls. */
export interface EventStreamHarness {
  readonly open: OpenEventStream;
  /**
   * The server sends one event with this data, a single line, to the connected client, and keeps the response
   * open. Called only once `open` has answered.
   */
  send(data: string): void;
  /** The requests that reached the server, in order. */
  requests(): readonly { readonly headers: Headers }[];
}

/** Builds a harness whose server behaves as the scenario says: a new one, with no requests, for each case. */
export type EventStreamFactory = (scenario: EventStreamScenario) => EventStreamHarness | Promise<EventStreamHarness>;

/** Each case fails rather than hangs: an `open` that never answers breaks the contract. */
const CASE_TIMEOUT_MS = 2_000;

/**
 * What every `OpenEventStream` promises `EventChannel`, for the double and for a product's `fetch` or `LoomClient`
 * request alike.
 */
export function describeEventStreamContract(name: string, makeHarness: EventStreamFactory): void {
  describe(`${name} honours the OpenEventStream contract`, () => {
    const accept = { Accept: "text/event-stream" };
    /** The signal is aborted when the case ends, so that no connection outlives it. */
    const openWith = (
      { open }: EventStreamHarness,
      headers: Readonly<Record<string, string>> = accept,
      abort = new AbortController(),
    ): Promise<Response> => {
      onTestFinished(() => abort.abort());
      return open({ headers, signal: abort.signal, redirect: "error" });
    };
    /** Reads until the text has arrived or the body ends. */
    const readUntil = async (reader: ReadableStreamDefaultReader<Uint8Array>, expected: string) => {
      const decoder = new TextDecoder();
      let text = "";
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        text += decoder.decode(chunk.value, { stream: true });
        if (text.includes(expected)) break;
      }
      return text;
    };
    const drain = async (reader: ReadableStreamDefaultReader<Uint8Array>) => {
      while (!(await reader.read()).done);
    };

    it(
      "answers an event stream whose body carries what the server sends, before the response ends",
      async () => {
        const harness = await makeHarness({});
        const response = await openWith(harness);
        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toMatch(/^text\/event-stream\b/i);
        const reader = response.body!.getReader();
        const data = "contract: café ☕";
        harness.send(data);
        await expect(readUntil(reader, data)).resolves.toContain(data);
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "sends the Accept and Last-Event-ID headers it is given",
      async () => {
        const harness = await makeHarness({});
        await openWith(harness, { ...accept, "Last-Event-ID": "contract-41" });
        const [request] = harness.requests();
        expect(request?.headers.get("accept")).toBe(accept.Accept);
        expect(request?.headers.get("last-event-id")).toBe("contract-41");
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "sends no Last-Event-ID when it is given none",
      async () => {
        const harness = await makeHarness({});
        await openWith(harness);
        expect(harness.requests()).toHaveLength(1);
        expect(harness.requests()[0]?.headers.has("last-event-id")).toBe(false);
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "answers a refusal with its status, as a Response or as an ApiError",
      async () => {
        for (const status of [401, 503]) {
          const harness = await makeHarness({ refuseWith: status });
          const outcome = await openWith(harness).then(
            (response) => ({ status: response.status }),
            (error: unknown) => error,
          );
          expect(outcome).toMatchObject({ status });
          if (outcome instanceof Error) expect(outcome.name).toBe("ApiError");
        }
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "rejects when the server cannot be reached",
      async () => {
        const harness = await makeHarness({ isOffline: true });
        await expect(openWith(harness)).rejects.toBeDefined();
      },
      CASE_TIMEOUT_MS,
    );

    it(
      "ends the read in flight when the signal aborts",
      async () => {
        const abort = new AbortController();
        const response = await openWith(await makeHarness({}), accept, abort);
        // Either way of ending will do: an error or the end of the body.
        const ending = drain(response.body!.getReader()).catch(() => undefined);
        abort.abort();
        await expect(ending).resolves.toBeUndefined();
      },
      CASE_TIMEOUT_MS,
    );
  });
}
