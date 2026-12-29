import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type TokenSource } from "../../../src/core";
import { LoomClient, type LoomClientOptions } from "../../../src/http";
import { FakeGuard, RecordingClient } from "./client-doubles";

const LIMIT_MS = 1_000;
const OTHER_ORIGIN = "http://other.test";
const INVALID_TOKEN = 'Bearer error="invalid_token"';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("LoomClient with a time limit", () => {
  const COMMANDS = ["POST", "PUT", "PATCH", "DELETE"] as const;

  const clientWith = (answer: () => Response | Promise<Response>, options: Partial<LoomClientOptions> = {}) =>
    new RecordingClient({ timeoutMs: LIMIT_MS, ...options }, answer);

  /** A `fetch` that never answers and never looks at its signal. */
  const silence = () => new Promise<Response>(() => undefined);

  const after = (ms: number, answer: () => Response) =>
    new Promise<Response>((resolve) => setTimeout(() => resolve(answer()), ms));

  const ok = () => Response.json({ tables: ["a"] });

  const failureOf = (call: Promise<unknown>) =>
    call.then(
      () => null,
      (error: unknown) => error,
    ) as Promise<ApiError>;

  /** Whether the call has settled, for what must not happen yet. */
  const watch = (call: Promise<unknown>) => {
    const state = { isSettled: false };
    void call.finally(() => (state.isSettled = true)).catch(() => undefined);
    return state;
  };

  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  const send = (client: LoomClient<import("./paths").Paths>, method: string, init: object = {}) => {
    const request = client.api[method as "GET"] as (path: "/tables", init?: object) => Promise<unknown>;
    return request("/tables", method === "GET" || method === "HEAD" ? init : { body: { name: "x" }, ...init });
  };

  /** A body that never ends, and whether it was cancelled. */
  const endlessBody = (status: number) => {
    const state = { isCancelled: false };
    const body = new ReadableStream<Uint8Array>({ cancel: () => void (state.isCancelled = true) });
    return { state, response: new Response(body, { status }) };
  };

  describe("the option", () => {
    it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 2_147_483_648, "5", null])(
      "refuses %s when the client is made",
      (timeoutMs) => {
        expect(() => clientWith(ok, { timeoutMs: timeoutMs as number })).toThrow(TypeError);
      },
    );

    it.each([1, 0.5, 2_147_483_647])("takes %s", (timeoutMs) => {
      expect(() => clientWith(ok, { timeoutMs })).not.toThrow();
    });

    it("sets no timer, passes the response on as it is and waits for ever when absent", async () => {
      const answered = ok();
      const plain = new RecordingClient({}, () => answered);
      expect((await plain.client.api.GET("/tables")).response).toBe(answered);
      const waiting = new RecordingClient({}, silence);
      const state = watch(waiting.client.api.GET("/tables"));
      await wait(0);
      expect(vi.getTimerCount()).toBe(0);
      await wait(2_147_483_647);
      expect(state.isSettled).toBe(false);
    });
  });

  describe("running out before the headers", () => {
    it.each(["GET", "HEAD"])("fails a %s with a retryable timeout, not before, and aborts it", async (method) => {
      const { client, sent } = clientWith(silence);
      const call = failureOf(send(client, method));
      const state = watch(call);
      await wait(LIMIT_MS - 1);
      expect(state.isSettled).toBe(false);
      await wait(1);
      const failure = await call;
      expect(failure).toBeInstanceOf(ApiError);
      expect(failure).toMatchObject({ status: 0, code: "timeout", isRetryable: true });
      expect(sent()[0]?.signal.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });

    it.each(COMMANDS)("leaves a %s unconfirmed, never to be sent again", async (method) => {
      const { client, sent } = clientWith(silence);
      const call = failureOf(send(client, method));
      await wait(LIMIT_MS);
      expect(await call).toMatchObject({ status: 0, code: "unconfirmed", isRetryable: false });
      await wait(10 * LIMIT_MS);
      expect(sent()).toHaveLength(1);
    });

    it("says timeout when the engine fails the request with an error of its own", async () => {
      const { client, sent } = clientWith(
        () =>
          new Promise<Response>((_resolve, reject) => {
            sent()[0]?.signal.addEventListener("abort", () => reject(new TypeError("engine")));
          }),
      );
      const call = failureOf(client.api.GET("/tables"));
      await wait(LIMIT_MS);
      expect(await call).toMatchObject({ code: "timeout" });
    });

    it("cancels the body of a response that arrives late", async () => {
      const late = endlessBody(200);
      const { client } = clientWith(() => after(LIMIT_MS + 1, () => late.response));
      const call = failureOf(client.api.GET("/tables"));
      await wait(LIMIT_MS + 1);
      expect(await call).toMatchObject({ code: "timeout" });
      expect(late.state.isCancelled).toBe(true);
    });

    it("hears a rejection that arrives late", async () => {
      const { client } = clientWith(
        () => new Promise<Response>((_resolve, reject) => setTimeout(() => reject(new TypeError("late")), 2_000)),
      );
      const call = failureOf(client.api.GET("/tables"));
      await wait(2_000);
      expect(await call).toMatchObject({ code: "timeout" });
    });

    it("limits a request to another origin too", async () => {
      const { client } = clientWith(silence);
      const call = failureOf(client.api.GET("/tables", { baseUrl: OTHER_ORIGIN }));
      await wait(LIMIT_MS);
      expect(await call).toMatchObject({ code: "timeout" });
    });

    it("starts counting once the credential is loaded", async () => {
      const tokenSource: TokenSource = {
        loadToken: () => new Promise((resolve) => setTimeout(() => resolve("t"), 5 * LIMIT_MS)),
      };
      const { client } = clientWith(() => after(LIMIT_MS - 1, ok), { tokenSource });
      const call = client.api.GET("/tables");
      await wait(6 * LIMIT_MS);
      expect((await call).data).toEqual({ tables: ["a"] });
    });

    it("gives each send its own time", async () => {
      const { client } = clientWith(() => after(LIMIT_MS - 1, ok));
      for (let turn = 0; turn < 2; turn++) {
        const call = client.api.GET("/tables");
        await wait(LIMIT_MS - 1);
        expect((await call).data).toEqual({ tables: ["a"] });
      }
    });

    it("leaves a network failure as it is, and no timer behind", async () => {
      const { client } = clientWith(() => Promise.reject(new TypeError("offline")));
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ code: "network_error" });
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe("after the headers", () => {
    it("never cuts a successful body, however long it lasts", async () => {
      let stream!: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({ start: (controller) => void (stream = controller) });
      const { client, sent } = clientWith(() => new Response(body));
      const { response } = await client.api.GET("/tables", { parseAs: "stream" });
      expect(vi.getTimerCount()).toBe(0);
      await wait(100 * LIMIT_MS);
      stream.enqueue(new TextEncoder().encode("late rows"));
      stream.close();
      expect(await response.text()).toBe("late rows");
      expect(sent()[0]?.signal.aborted).toBe(false);
    });

    it("still cuts the body when the caller aborts, with the caller's reason", async () => {
      const caller = new AbortController();
      const reason = new Error("left the screen");
      const late = endlessBody(200);
      const { client } = clientWith(() => late.response);
      const { response } = await client.api.GET("/tables", { parseAs: "stream", signal: caller.signal });
      const read = failureOf(response.text());
      caller.abort(reason);
      expect(await read).toBe(reason);
      expect(late.state.isCancelled).toBe(true);
    });

    it("lets a command follow a redirect as it does without a limit", async () => {
      const { client, sent } = clientWith(ok);
      await send(client, "POST");
      expect(sent()[0]?.redirect).toBe("follow");
    });
  });

  describe("the body of a refusal", () => {
    it.each(["GET", "POST"])("keeps the status of a %s when its body runs out of time", async (method) => {
      const stuck = endlessBody(500);
      const { client } = clientWith(() => after(600, () => stuck.response));
      const call = failureOf(send(client, method));
      const state = watch(call);
      await wait(LIMIT_MS - 1);
      expect(state.isSettled).toBe(false);
      await wait(1);
      expect(await call).toMatchObject({ status: 500, code: "http_500" });
      expect(stuck.state.isCancelled).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("is read whole when it arrives in time", async () => {
      const { client } = clientWith(() => Response.json({ detail: { code: "gone", message: "no" } }, { status: 404 }));
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ status: 404, code: "gone", message: "no" });
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe("the caller's abort", () => {
    it.each([
      ["its own reason", new Error("left the screen")],
      ["none", undefined],
    ])("is rethrown untouched with %s, whatever fetch makes of the signal", async (_case, reason) => {
      const caller = new AbortController();
      const { client, sent } = clientWith(silence);
      const call = failureOf(client.api.GET("/tables", { signal: caller.signal }));
      await wait(LIMIT_MS / 2);
      caller.abort(reason);
      expect(await call).toBe(caller.signal.reason);
      expect(sent()[0]?.signal.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("loses to a limit that ran out first", async () => {
      const caller = new AbortController();
      const { client } = clientWith(silence);
      const call = failureOf(client.api.GET("/tables", { signal: caller.signal }));
      await wait(LIMIT_MS);
      caller.abort();
      expect(await call).toMatchObject({ code: "timeout" });
    });

    it("sends nothing when it came before", async () => {
      const { client, sent } = clientWith(ok);
      const call = failureOf(client.api.GET("/tables", { signal: AbortSignal.abort() }));
      expect(await call).toMatchObject({ name: "AbortError" });
      expect(sent()).toEqual([]);
    });
  });

  describe("under a session", () => {
    const underSession = (answers: (() => Response | Promise<Response>)[]) => {
      const guard = new FakeGuard();
      const recording = clientWith(() => (answers.shift() ?? ok)(), { session: guard });
      return { guard, ...recording, client: recording.client, sent: recording.sent };
    };

    const refusal = () =>
      Response.json(
        { detail: { code: "x", message: "refused" } },
        { status: 401, headers: { "www-authenticate": INVALID_TOKEN } },
      );

    it("fails a read with timeout", async () => {
      const { client } = underSession([silence]);
      const call = failureOf(client.api.GET("/tables"));
      await wait(LIMIT_MS);
      expect(await call).toMatchObject({ code: "timeout", isRetryable: true });
    });

    it.each(COMMANDS)("sends a %s that runs out exactly once, and renews nothing", async (method) => {
      const { guard, client, sent } = underSession([silence]);
      const call = failureOf(send(client, method));
      await wait(10 * LIMIT_MS);
      expect(await call).toMatchObject({ code: "unconfirmed", isRetryable: false });
      expect(sent()).toHaveLength(1);
      expect(guard.refused).toEqual([]);
    });

    it("gives the repeat its own time, and none to the renewal", async () => {
      const { guard, client, sent } = underSession([() => after(LIMIT_MS - 1, refusal), () => after(LIMIT_MS - 1, ok)]);
      guard.answer = () => new Promise((resolve) => setTimeout(() => resolve(true), 5 * LIMIT_MS));
      const call = client.api.GET("/tables");
      await wait(7 * LIMIT_MS);
      expect((await call).data).toEqual({ tables: ["a"] });
      expect(sent()).toHaveLength(2);
    });

    it.each([
      ["GET", "timeout"],
      ["POST", "unconfirmed"],
    ])("fails a repeated %s that runs out with %s", async (method, code) => {
      const { client, sent } = underSession([refusal, silence]);
      const call = failureOf(send(client, method));
      await wait(LIMIT_MS);
      expect(await call).toMatchObject({ code });
      expect(sent()).toHaveLength(2);
    });

    it("says the session ended when it did first, even to a fetch that ignores its signal", async () => {
      const { guard, client } = underSession([silence]);
      const call = failureOf(client.api.POST("/tables", { body: { name: "x" } }));
      await wait(LIMIT_MS / 2);
      guard.end();
      expect(await call).toMatchObject({ code: "session_ended" });
      expect(vi.getTimerCount()).toBe(0);
    });

    it("says timeout when the limit ran out before the session ended", async () => {
      const { guard, client } = underSession([silence]);
      const call = failureOf(client.api.GET("/tables"));
      await wait(LIMIT_MS);
      const failure = await call;
      guard.end();
      expect(failure).toMatchObject({ code: "timeout" });
    });

    it("keeps the status of a refusal whose body runs out, and renews for it", async () => {
      const stuck = new ReadableStream<Uint8Array>();
      const { guard, client, sent } = underSession([
        () => new Response(stuck, { status: 401, headers: { "www-authenticate": INVALID_TOKEN } }),
      ]);
      const call = client.api.GET("/tables");
      await wait(LIMIT_MS);
      expect((await call).data).toEqual({ tables: ["a"] });
      expect(guard.refused).toEqual([1]);
      expect(sent()).toHaveLength(2);
    });
  });
});
