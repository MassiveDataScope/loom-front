import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type SessionGuard, type TokenSource } from "../../../src/core";
import { LoomClient, type LoomClientOptions } from "../../../src/http";
import { CookieSessionGateway, Session, TokenSessionGateway } from "../../../src/session";
import { CSRF, RecordingClient, csrfSource } from "./client-doubles";
import type { Paths } from "./paths";
import { Garbage } from "../../support/garbage.js";

const INVALID_TOKEN = 'Bearer error="invalid_token"';
const STEP_UP = 'Bearer error="insufficient_user_authentication", max_age="300"';

/** A guard the test drives by hand, which records what the client asks of it. */
class FakeGuard implements SessionGuard {
  epoch = 1;
  readonly refused: number[] = [];
  readonly reported: number[] = [];
  private controller = new AbortController();
  answer: () => Promise<boolean> = async () => true;
  /** Whether the browser's credential is still the session's; renewing makes it so unless told otherwise. */
  isCurrent = true;
  isRepinned = true;
  /** What a refusal after renewing does: end, as a `Session` does. */
  onReport: () => void = () => this.end();

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  end(): void {
    this.controller.abort(ApiError.fromSessionEnd());
  }

  restart(): void {
    this.controller = new AbortController();
    this.epoch++;
  }

  async renew(refusedEpoch: number): Promise<boolean> {
    this.refused.push(refusedEpoch);
    const isAlive = await this.answer();
    if (isAlive && this.isRepinned) this.isCurrent = true;
    if (isAlive) this.epoch++;
    else this.end();
    return isAlive;
  }

  isCredentialCurrent(): boolean {
    return this.isCurrent;
  }

  reportRenewedRefusal(refusedEpoch: number): void {
    this.reported.push(refusedEpoch);
    this.onReport();
  }
}

afterEach(() => vi.restoreAllMocks());

describe("LoomClient with a session", () => {
  /** A token that changes with each credential of the guard. */
  const tokensOf = (guard: FakeGuard): TokenSource => ({ loadToken: async () => `token-${guard.epoch}` });

  const refusal = (authenticate?: string, status = 401, code = "x") =>
    Response.json(
      { detail: { code, message: "refused" } },
      { status, headers: authenticate ? { "www-authenticate": authenticate } : {} },
    );

  /** A client with a session whose server answers, in order, what `answers` holds; then 200. */
  function clientWith(
    answers: (Response | (() => Response | Promise<Response>))[] = [],
    options: Partial<LoomClientOptions> = {},
  ) {
    const guard = new FakeGuard();
    const recording = new RecordingClient({ session: guard, tokenSource: tokensOf(guard), ...options }, async () => {
      const next = answers.shift();
      return typeof next === "function" ? next() : (next ?? Response.json({ tables: [] }));
    });
    return { guard, ...recording, client: recording.client, sent: recording.sent };
  }

  const failureOf = (call: Promise<unknown>) =>
    call.then(
      () => null,
      (error: unknown) => error,
    ) as Promise<ApiError>;

  const authorizationsOf = (requests: Request[]) => requests.map((request) => request.headers.get("authorization"));

  it("renews with the epoch in force before the token was loaded", async () => {
    const guard = new FakeGuard();
    const tokenSource: TokenSource = {
      loadToken: async () => {
        guard.epoch = 5;
        return "t";
      },
    };
    const answers = [refusal(INVALID_TOKEN)];
    const { client } = new RecordingClient({ session: guard, tokenSource }, () => answers.shift() ?? Response.json({}));
    await client.api.GET("/tables");
    expect(guard.refused).toEqual([1]);
  });

  describe("an ended session", () => {
    it("sends nothing", async () => {
      const { guard, client, sent } = clientWith();
      guard.end();
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ code: "session_ended" });
      expect(sent()).toEqual([]);
    });

    it("sends nothing when it ends while the token is loaded", async () => {
      const guard = new FakeGuard();
      const tokenSource: TokenSource = {
        loadToken: async () => {
          guard.end();
          return "t";
        },
      };
      const { client, sent } = new RecordingClient({ session: guard, tokenSource });
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ code: "session_ended" });
      expect(sent()).toEqual([]);
    });

    it("cancels a request in flight", async () => {
      const guard = new FakeGuard();
      const client = new LoomClient<Paths>({
        baseUrl: "http://api.test",
        session: guard,
        fetch: (request) =>
          new Promise((_, reject) => {
            request.signal.addEventListener("abort", () => reject(request.signal.reason));
            guard.end();
          }),
      });
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ code: "session_ended" });
    });

    it("discards a response that arrives afterwards", async () => {
      let isCancelled = false;
      const late = new Response(new ReadableStream({ cancel: () => void (isCancelled = true) }));
      const { guard, client } = clientWith([
        () => {
          guard.end();
          return late;
        },
      ]);
      expect(await failureOf(client.api.GET("/tables", { parseAs: "stream" }))).toMatchObject({
        code: "session_ended",
      });
      expect(isCancelled).toBe(true);
    });

    it("says so rather than the refusal it was reading", async () => {
      const { guard, client } = clientWith([
        () => {
          guard.end();
          return refusal(undefined, 403);
        },
      ]);
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ code: "session_ended" });
    });

    it("leaves the caller's own abort as it was", async () => {
      const caller = new AbortController();
      const reason = new DOMException("The caller left", "AbortError");
      const { client, guard } = clientWith([
        () => {
          caller.abort(reason);
          return Promise.reject(reason);
        },
      ]);
      await expect(client.api.GET("/tables", { signal: caller.signal })).rejects.toBe(reason);
      expect(guard.refused).toEqual([]);
    });
  });

  describe("while a body is read, on a real server", () => {
    let server: Server | undefined;
    afterEach(async () => {
      server?.closeAllConnections();
      await new Promise((closed) => (server ? server.close(closed) : closed(undefined)));
    });

    /** A server that sends part of a body and never ends it. */
    async function stalling(): Promise<string> {
      server = createServer((_request, response) => {
        response.writeHead(200, { "content-type": "application/json" });
        response.write('{"tables":');
      });
      await new Promise<void>((listening) => server!.listen(0, "127.0.0.1", listening));
      const address = server.address();
      return `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
    }

    it.each(["json", "stream"] as const)("fails the %s read with session_ended", async (parseAs) => {
      const guard = new FakeGuard();
      const client = new LoomClient<Paths>({ baseUrl: await stalling(), session: guard });
      setTimeout(() => guard.end(), 30);
      const read = client.api
        .GET("/tables", { parseAs })
        .then(({ response }) => (parseAs === "stream" ? response.text() : undefined));
      expect(await failureOf(read)).toMatchObject({ code: "session_ended" });
    });

    // Engines lose the signal of a read in flight when they collect it: Node always, Safari's now and then.
    it.each(["json", "stream"] as const)("fails the %s read even after a collection", async (parseAs) => {
      const guard = new FakeGuard();
      const client = new LoomClient<Paths>({ baseUrl: await stalling(), session: guard });
      const read = client.api
        .GET("/tables", { parseAs })
        .then(({ response }) => (parseAs === "stream" ? response.text() : undefined));
      const failure = failureOf(read);
      await new Promise((resolve) => setTimeout(resolve, 50));
      await Garbage.collect();
      guard.end();
      expect(await failure).toMatchObject({ code: "session_ended" });
    });
  });

  describe("the answer it passes on", () => {
    it("keeps its status, headers and body", async () => {
      const { client } = clientWith([Response.json({ tables: [] }, { status: 201, headers: { etag: "v1" } })]);
      const { data, response } = await client.api.GET("/tables");
      expect([response.status, response.headers.get("etag"), data]).toEqual([201, "v1", { tables: [] }]);
    });

    it("keeps its address", async () => {
      const answer = Response.json({});
      Object.defineProperty(answer, "url", { value: "https://api.test/tables" });
      const { client } = clientWith([answer]);
      expect((await client.api.GET("/tables")).response.url).toBe("https://api.test/tables");
    });

    it("gives copies with the same address, down to a copy of a copy", async () => {
      const answer = Response.json({ tables: [] });
      Object.defineProperty(answer, "url", { value: "https://api.test/tables" });
      const { client } = clientWith([answer]);
      const { response } = await client.api.GET("/tables", { parseAs: "stream" });
      const copy = response.clone().clone();
      expect([copy.url, copy.redirected, copy.type]).toEqual([
        "https://api.test/tables",
        response.redirected,
        response.type,
      ]);
      await expect(copy.json()).resolves.toEqual({ tables: [] });
    });

    it("fails as its source does, and cancels it when the reader leaves", async () => {
      const broken = new Response(new ReadableStream({ pull: (body) => body.error(new TypeError("cut")) }));
      let left: unknown;
      const endless = new Response(new ReadableStream({ cancel: (reason) => void (left = reason) }));
      const { client } = clientWith([broken, endless]);
      const first = await client.api.GET("/tables", { parseAs: "stream" });
      await expect(first.response.text()).rejects.toThrow("cut");
      const second = await client.api.GET("/tables", { parseAs: "stream" });
      await second.response.body?.cancel("enough");
      expect(left).toBe("enough");
    });

    it("leaves nothing on the session once read", async () => {
      const { guard, client } = clientWith([Response.json({}), Response.json({})]);
      const added = vi.spyOn(guard.signal, "addEventListener");
      const removed = vi.spyOn(guard.signal, "removeEventListener");
      await client.api.GET("/tables");
      expect(added).toHaveBeenCalled();
      for (const [, listener] of added.mock.calls)
        expect(removed.mock.calls.map((call) => call[1])).toContain(listener);
    });
  });

  describe("a 401", () => {
    it.each([
      ["the header", refusal(STEP_UP)],
      ["the body's code alone", refusal(undefined, 401, "insufficient_authentication")],
    ])("that asks to confirm identity by %s is passed on with its challenge", async (_title, response) => {
      const { guard, client, sent } = clientWith([response]);
      const failure = await failureOf(client.api.GET("/tables"));
      expect(failure.challenge?.isConfirmationRequired).toBe(true);
      expect(guard.refused).toEqual([]);
      expect(sent()).toHaveLength(1);
    });

    it("ends in session_ended when the session cannot be renewed", async () => {
      const { guard, client, sent } = clientWith([refusal(INVALID_TOKEN)]);
      guard.answer = async () => false;
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ code: "session_ended" });
      expect(sent()).toHaveLength(1);
    });

    it("passes on why it could not be renewed, leaving the session", async () => {
      const { guard, client, sent } = clientWith([refusal(INVALID_TOKEN)]);
      const offline = ApiError.fromNetworkFailure(new TypeError("offline"));
      guard.answer = () => Promise.reject(offline);
      expect(await failureOf(client.api.GET("/tables"))).toBe(offline);
      expect(guard.signal.aborted).toBe(false);
      expect(sent()).toHaveLength(1);
    });

    it.each(["GET", "HEAD"] as const)("repeats a %s once renewed, whatever the header says", async (method) => {
      const { client, sent } = clientWith([refusal()]);
      const { response } = await (method === "GET" ? client.api.GET("/tables") : client.api.HEAD("/tables"));
      expect(response.status).toBe(200);
      expect(authorizationsOf(sent())).toEqual(["Bearer token-1", "Bearer token-2"]);
    });

    it.each(["POST", "PUT", "PATCH", "DELETE"] as const)(
      "repeats a %s refused with invalid_token, whole and authorised again",
      async (method) => {
        const csrfTokens = ["csrf-1", "csrf-2"];
        const { client, sent } = clientWith([refusal(INVALID_TOKEN)], {
          csrf: { source: { loadCsrfToken: () => csrfTokens.shift() ?? null } },
        });
        const call = {
          POST: () => client.api.POST("/tables", { body: { name: "x" } }),
          PUT: () => client.api.PUT("/tables", { body: { name: "x" } }),
          PATCH: () => client.api.PATCH("/tables", { body: { name: "x" } }),
          DELETE: () => client.api.DELETE("/tables"),
        }[method];
        await call();
        const [first, second] = sent();
        expect(second?.method).toBe(method);
        expect(second?.url).toBe(first?.url);
        expect(second?.headers.get("authorization")).toBe("Bearer token-2");
        expect(second?.headers.get("x-csrf-token")).toBe("csrf-2");
        expect(second?.redirect).toBe("error");
        if (method !== "DELETE") await expect(second?.json()).resolves.toEqual({ name: "x" });
      },
    );

    it.each(["POST", "PUT", "PATCH", "DELETE"] as const)(
      "renews but does not repeat a %s refused without it, and passes the 401 on",
      async (method) => {
        const { guard, client, sent } = clientWith([refusal("Bearer")]);
        const call = {
          POST: () => client.api.POST("/tables", { body: { name: "x" } }),
          PUT: () => client.api.PUT("/tables", { body: { name: "x" } }),
          PATCH: () => client.api.PATCH("/tables", { body: { name: "x" } }),
          DELETE: () => client.api.DELETE("/tables"),
        }[method];
        expect(await failureOf(call())).toMatchObject({ status: 401 });
        expect(guard.refused).toEqual([1]);
        expect(sent()).toHaveLength(1);
      },
    );

    it("keeps no credential or CSRF token of the first attempt on the repeat", async () => {
      const tokens = ["old-token"];
      const csrfTokens = ["old-csrf"];
      const { client, sent } = clientWith([refusal()], {
        tokenSource: { loadToken: async () => tokens.shift() ?? null },
        csrf: { source: { loadCsrfToken: () => csrfTokens.shift() ?? null } },
      });
      await client.api.GET("/tables");
      expect(authorizationsOf(sent())).toEqual(["Bearer old-token", null]);
      expect(sent()[1]?.redirect).toBe("follow");
    });

    it("leaves an Authorization the caller set: no renewal and no repeat", async () => {
      const { guard, client, sent } = clientWith([refusal(INVALID_TOKEN)], { tokenSource: undefined });
      const failure = await failureOf(client.api.GET("/tables", { headers: { Authorization: "Bearer own" } }));
      expect(failure).toMatchObject({ status: 401 });
      expect(guard.refused).toEqual([]);
      expect(sent()).toHaveLength(1);
    });

    it("keeps a CSRF header the caller set on the repeat", async () => {
      const { client, sent } = clientWith([refusal(INVALID_TOKEN)]);
      await client.api.POST("/tables", { body: { name: "x" }, headers: { "X-CSRF-Token": "own" } });
      expect(sent()[1]?.headers.get("x-csrf-token")).toBe("own");
    });

    it("again with invalid_token ends the session, without renewing again", async () => {
      const { guard, client, sent } = clientWith([refusal(INVALID_TOKEN), refusal(INVALID_TOKEN)]);
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ code: "session_ended" });
      expect(guard.refused).toEqual([1]);
      expect(guard.reported).toEqual([2]);
      expect(sent()).toHaveLength(2);
    });

    it("again with invalid_token, for a credential already replaced, is passed on", async () => {
      const { guard, client } = clientWith([refusal(INVALID_TOKEN), refusal(INVALID_TOKEN)]);
      guard.onReport = () => undefined;
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ status: 401 });
    });

    it.each([
      ["without it", refusal("Bearer")],
      ["asking to confirm identity", refusal(STEP_UP)],
    ])("again %s is passed on and keeps the session", async (_title, second) => {
      const { guard, client, sent } = clientWith([refusal(INVALID_TOKEN), second]);
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ status: 401 });
      expect(guard.reported).toEqual([]);
      expect(guard.signal.aborted).toBe(false);
      expect(sent()).toHaveLength(2);
    });

    it("is not repeated into a session that began while it was being renewed", async () => {
      const { guard, client, sent } = clientWith([refusal(INVALID_TOKEN)]);
      guard.answer = async () => {
        guard.end();
        guard.restart();
        return true;
      };
      expect(await failureOf(client.api.POST("/tables", { body: { name: "x" } }))).toMatchObject({
        code: "session_ended",
      });
      expect(sent()).toHaveLength(1);
    });

    it("stops waiting for the renewal when the caller aborts", async () => {
      const { guard, client, sent } = clientWith([refusal(INVALID_TOKEN)]);
      const caller = new AbortController();
      guard.answer = () => {
        caller.abort();
        return new Promise(() => undefined);
      };
      await expect(client.api.GET("/tables", { signal: caller.signal })).rejects.toMatchObject({ name: "AbortError" });
      expect(sent()).toHaveLength(1);
    });
  });

  it.each([
    ["a 403", () => refusal(undefined, 403, "forbidden")],
    ["a 503", () => refusal(undefined, 503)],
    ["a network failure", () => Promise.reject(new TypeError("offline"))],
  ])("never touches the session on %s", async (_title, answer) => {
    const { guard, client, sent } = clientWith([answer]);
    await failureOf(client.api.GET("/tables"));
    expect(guard.refused).toEqual([]);
    expect(guard.reported).toEqual([]);
    expect(guard.signal.aborted).toBe(false);
    expect(sent()).toHaveLength(1);
  });

  it("neither renews for another origin nor tells it anything of the session", async () => {
    const { guard, client, sent } = clientWith([refusal(INVALID_TOKEN)]);
    const failure = await failureOf(client.api.GET("/tables", { baseUrl: "http://evil.example" }));
    expect(failure).toMatchObject({ status: 401 });
    expect(guard.refused).toEqual([]);
    guard.end();
    await client.api.GET("/tables", { baseUrl: "http://evil.example" });
    expect(authorizationsOf(sent())).toEqual([null, null]);
  });

  it("copies no request without a session", async () => {
    const clone = vi.spyOn(Request.prototype, "clone");
    const { client } = new RecordingClient({ csrf: { source: csrfSource } });
    await client.api.POST("/tables", { body: { name: CSRF } });
    expect(clone).not.toHaveBeenCalled();
  });

  it("serves ten requests refused at once with one renewal and no error", async () => {
    let requested = 0;
    const gateway: TokenSessionGateway = new TokenSessionGateway({
      requestToken: async () => `token-${++requested}`,
      loadAccount: async () => ({ id: "u-1", name: "Ada", roles: [] }),
      signOut: async () => undefined,
    });
    const session = new Session({ gateway });
    await session.start();
    const client = new LoomClient<Paths>({
      baseUrl: "http://api.test",
      session,
      tokenSource: gateway,
      fetch: async (request) =>
        request.headers.get("authorization") === "Bearer token-1" ? refusal(INVALID_TOKEN) : Response.json({}),
    });
    const calls = Array.from({ length: 10 }, () => client.api.POST("/tables", { body: { name: "x" } }));
    const results = await Promise.all(calls);
    expect(results.map(({ response }) => response.status)).toEqual(Array(10).fill(200));
    expect(requested).toBe(2);
  });

  describe("when another person has signed in behind the session", () => {
    const ADA = { id: "u-1", name: "Ada", roles: [] };
    const BOB = { id: "u-2", name: "Bob", roles: [] };

    /** A token session of Ada's whose provider now gives Bob's tokens, and whose account read can be held. */
    async function replacedTokenSession() {
      let person = ADA;
      let release: () => void = () => undefined;
      let gate: Promise<void> = Promise.resolve();
      const gateway: TokenSessionGateway = new TokenSessionGateway({
        requestToken: async () => `token-of-${person.name}`,
        loadAccount: async (token) => {
          await gate;
          return token === "token-of-Bob" ? BOB : ADA;
        },
        signOut: async () => undefined,
      });
      const session = new Session({ gateway });
      await session.start();
      person = BOB;
      const sent: Request[] = [];
      const client = new LoomClient<Paths>({
        baseUrl: "http://api.test",
        session,
        tokenSource: gateway,
        fetch: async (request) => {
          sent.push(request);
          return refusal(INVALID_TOKEN);
        },
      });
      const hold = () => (gate = new Promise((resolve) => (release = resolve)));
      return { session, client, sent, hold, release: () => release() };
    }

    it("never sends again a command refused with invalid_token", async () => {
      const { client, sent, session } = await replacedTokenSession();
      const failure = await failureOf(client.api.POST("/tables", { body: { name: "x" } }));
      expect(failure).toMatchObject({ code: "session_ended" });
      await vi.waitFor(() => expect(session.getSnapshot().account).toEqual(BOB));
      expect(authorizationsOf(sent)).toEqual(["Bearer token-of-Ada"]);
    });

    it("never carries the other's token on a read started during the renewal", async () => {
      const { client, sent, hold, release } = await replacedTokenSession();
      void hold();
      const first = failureOf(client.api.GET("/tables"));
      await vi.waitFor(() => expect(sent).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 10));
      const second = failureOf(client.api.GET("/tables"));
      await vi.waitFor(() => expect(sent).toHaveLength(2));
      release();
      expect(await first).toMatchObject({ code: "session_ended" });
      expect(await second).toMatchObject({ code: "session_ended" });
      expect(authorizationsOf(sent)).toEqual(["Bearer token-of-Ada", "Bearer token-of-Ada"]);
    });

    it("never sends a command again in cookie mode either", async () => {
      let person = ADA;
      const gateway = new CookieSessionGateway({ loadAccount: async () => person, signOut: async () => undefined });
      const session = new Session({ gateway });
      await session.start();
      person = BOB;
      const sent: Request[] = [];
      const client = new LoomClient<Paths>({
        baseUrl: "http://api.test",
        session,
        fetch: async (request) => {
          sent.push(request);
          return refusal(INVALID_TOKEN);
        },
      });
      const failure = await failureOf(client.api.POST("/tables", { body: { name: "x" } }));
      expect(failure).toMatchObject({ code: "session_ended" });
      expect(sent).toHaveLength(1);
      await vi.waitFor(() => expect(session.getSnapshot().account).toEqual(BOB));
    });
  });

  describe("a 403 csrf_rejected, which the server did not apply", () => {
    const rejected = () => refusal(undefined, 403, "csrf_rejected");

    it.each(["GET", "POST", "PUT", "DELETE"] as const)("renews and repeats a %s once", async (method) => {
      const { guard, client, sent } = clientWith([rejected()]);
      const request = client.api[method] as (path: "/tables", init?: object) => Promise<unknown>;
      await request("/tables", method === "GET" ? {} : { body: { name: "x" } });
      expect(guard.refused).toEqual([1]);
      expect(sent()).toHaveLength(2);
    });

    it("reads the CSRF token again for the repeat", async () => {
      const tokens = ["old", "new"];
      const { client, sent } = clientWith([rejected()], {
        csrf: { source: { loadCsrfToken: () => tokens.shift() ?? null } },
      });
      await client.api.POST("/tables", { body: { name: "x" } });
      expect(sent().map((request) => request.headers.get("x-csrf-token"))).toEqual(["old", "new"]);
    });

    it("passes a second one on and keeps the session", async () => {
      const { guard, client, sent } = clientWith([rejected(), rejected()]);
      const failure = await failureOf(client.api.POST("/tables", { body: { name: "x" } }));
      expect(failure).toMatchObject({ status: 403, code: "csrf_rejected" });
      expect(sent()).toHaveLength(2);
      expect(guard.refused).toEqual([1]);
      expect(guard.reported).toEqual([]);
      expect(guard.signal.aborted).toBe(false);
    });

    it("shares the one repeat with the 401", async () => {
      const { guard, client, sent } = clientWith([refusal(INVALID_TOKEN), rejected()]);
      const failure = await failureOf(client.api.POST("/tables", { body: { name: "x" } }));
      expect(failure).toMatchObject({ code: "csrf_rejected" });
      expect(sent()).toHaveLength(2);
      expect(guard.refused).toEqual([1]);
    });

    it("sends nothing more when the session turns out to be over", async () => {
      const { guard, client, sent } = clientWith([rejected()]);
      guard.answer = async () => false;
      expect(await failureOf(client.api.POST("/tables", { body: { name: "x" } }))).toMatchObject({
        code: "session_ended",
      });
      expect(sent()).toHaveLength(1);
    });
  });

  describe("a cookie session whose cookie changed behind it", () => {
    const ADA = { id: "u-1", name: "Ada", roles: [] };
    const BOB = { id: "u-2", name: "Bob", roles: [] };

    /** A server that applies a command only when its header names the session of the cookie the browser holds. */
    async function cookieSession(onSend: (browser: { cookie: string; person: typeof ADA }) => void = () => {}) {
      const browser = { cookie: "csrf-ada", person: ADA };
      const applied: string[] = [];
      const gateway = new CookieSessionGateway(
        { loadAccount: async () => browser.person, signOut: async () => undefined },
        { loadCsrfToken: () => browser.cookie },
      );
      const session = new Session({ gateway });
      await session.start();
      const sent: Request[] = [];
      const client = new LoomClient<Paths>({
        baseUrl: "http://api.test",
        session,
        csrf: { source: gateway },
        fetch: async (request) => {
          sent.push(request);
          onSend(browser);
          if (request.headers.get("x-csrf-token") !== browser.cookie) return refusal(undefined, 403, "csrf_rejected");
          applied.push(browser.person.name);
          return Response.json({});
        },
      });
      return { browser, applied, sent, session, client };
    }

    it("never applies as another person a command of the one on screen", async () => {
      const { browser, applied, sent, session, client } = await cookieSession();
      Object.assign(browser, { cookie: "csrf-bob", person: BOB });
      const failure = await failureOf(client.api.POST("/tables", { body: { name: "x" } }));
      expect(failure).toMatchObject({ code: "session_ended" });
      expect(applied).toEqual([]);
      expect(sent).toEqual([]);
      await vi.waitFor(() => expect(session.getSnapshot().account).toEqual(BOB));
    });

    it("sends no read either under another person's cookie", async () => {
      const { browser, sent, client } = await cookieSession();
      Object.assign(browser, { cookie: "csrf-bob", person: BOB });
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ code: "session_ended" });
      expect(sent).toEqual([]);
    });

    it("has the server refuse, once, a command whose cookie changed on the way", async () => {
      const { applied, sent, client } = await cookieSession((browser) =>
        Object.assign(browser, { cookie: "csrf-bob", person: BOB }),
      );
      const failure = await failureOf(client.api.POST("/tables", { body: { name: "x" } }));
      expect(failure).toMatchObject({ code: "session_ended" });
      expect(applied).toEqual([]);
      expect(sent).toHaveLength(1);
    });

    it("applies it once, with the new value, after the same person signed in again", async () => {
      const { browser, applied, sent, client } = await cookieSession();
      browser.cookie = "csrf-ada-2";
      await client.api.POST("/tables", { body: { name: "x" } });
      expect(applied).toEqual(["Ada"]);
      expect(sent.map((request) => request.headers.get("x-csrf-token"))).toEqual(["csrf-ada-2"]);
    });
  });

  describe("a browser credential that is no longer the session's", () => {
    const offline = () => Promise.reject(ApiError.fromNetworkFailure(new TypeError("offline")));
    const command = (client: LoomClient<Paths>) => client.api.POST("/tables", { body: { name: "x" } });

    /** A server during whose answer the cookie changes. */
    function changingCookie(response: () => Response = () => Response.json({ tables: ["theirs"] })) {
      const all = clientWith([
        () => {
          all.guard.isCurrent = false;
          return response();
        },
      ]);
      return all;
    }

    it("sends nothing before renewing, and then sends", async () => {
      const { guard, client, sent } = clientWith();
      guard.isCurrent = false;
      await client.api.GET("/tables");
      expect(guard.refused).toEqual([1]);
      expect(sent()).toHaveLength(1);
    });

    it.each(["GET", "POST"] as const)("sends no %s when the session is over", async (method) => {
      const { guard, client, sent } = clientWith();
      Object.assign(guard, { isCurrent: false, answer: async () => false });
      const call = method === "GET" ? client.api.GET("/tables") : command(client);
      expect(await failureOf(call)).toMatchObject({ code: "session_ended" });
      expect(sent()).toEqual([]);
    });

    it("sends nothing while the account cannot be read, and tries again on the next request", async () => {
      const { guard, client, sent } = clientWith();
      Object.assign(guard, { isCurrent: false, answer: offline });
      expect(await failureOf(command(client))).toMatchObject({ code: "network_error" });
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ code: "network_error" });
      expect(sent()).toEqual([]);
      expect(guard.refused).toHaveLength(2);
    });

    it("sends nothing when renewing does not make it current", async () => {
      const { guard, client, sent } = clientWith();
      Object.assign(guard, { isCurrent: false, isRepinned: false });
      expect(await failureOf(client.api.GET("/tables"))).toMatchObject({ code: "network_error" });
      expect(sent()).toEqual([]);
    });

    it("discards the answer of a read and reads again", async () => {
      const { client, sent } = changingCookie();
      const { data } = await client.api.GET("/tables");
      expect(data).toEqual({ tables: [] });
      expect(sent()).toHaveLength(2);
    });

    it("discards an error answered meanwhile too", async () => {
      const { client, sent } = changingCookie(() => refusal(undefined, 404));
      await client.api.GET("/tables");
      expect(sent()).toHaveLength(2);
    });

    it("returns nothing of a repeat that was answered under yet another cookie", async () => {
      const stale = () => {
        all.guard.isCurrent = false;
        return Response.json({ tables: ["theirs"] });
      };
      const all = clientWith([stale, stale]);
      expect(await failureOf(all.client.api.GET("/tables"))).toMatchObject({ code: "network_error" });
      expect(all.sent()).toHaveLength(2);
    });

    it.each([
      ["renewed", async () => true],
      ["not to be had", offline],
    ])("never repeats an answered command: its outcome is unknown when the account is %s", async (_case, answer) => {
      const { guard, client, sent } = changingCookie();
      guard.answer = answer;
      const failure = await failureOf(command(client));
      expect(failure).toMatchObject({ code: "unconfirmed", isRetryable: false });
      expect(sent()).toHaveLength(1);
      expect(guard.refused).toHaveLength(1);
    });

    it("says the session ended to a command whose answer arrived under another's", async () => {
      const { guard, client } = changingCookie();
      guard.answer = async () => false;
      expect(await failureOf(command(client))).toMatchObject({ code: "session_ended" });
    });

    it("checks a request with the caller's own credential too", async () => {
      const { guard, client, sent } = clientWith();
      Object.assign(guard, { isCurrent: false, answer: async () => false });
      const call = client.api.GET("/tables", { headers: { Authorization: "Bearer own" } });
      expect(await failureOf(call)).toMatchObject({ code: "session_ended" });
      expect(sent()).toEqual([]);
    });
  });

  describe("a command whose refusal does not say the credential was refused", () => {
    it.each([
      ["network failure", () => Promise.reject(ApiError.fromNetworkFailure(new TypeError("offline")))],
      ["503", () => Promise.reject(ApiError.fromLoomBody(503, undefined))],
    ])("gets that 401 back when renewing meets a %s", async (_case, answer) => {
      const { guard, client, sent } = clientWith([refusal(undefined)]);
      guard.answer = answer;
      const failure = await failureOf(client.api.POST("/tables", { body: { name: "x" } }));
      expect(failure).toMatchObject({ status: 401, isRetryable: false });
      expect(sent()).toHaveLength(1);
    });
  });

  describe("redirects under a session", () => {
    it.each(["POST", "PUT", "DELETE", "PATCH"] as const)("never follows one for a %s", async (method) => {
      const { client, sent } = clientWith([], { csrf: undefined, tokenSource: undefined });
      const request = client.api[method as "POST"] as (path: "/tables", init?: object) => Promise<unknown>;
      await request("/tables", { body: { name: "x" } });
      expect(sent()[0]?.redirect).toBe("error");
    });

    it("still follows one for a read, and for a command without a session", async () => {
      const { client, sent } = clientWith([], { tokenSource: undefined });
      await client.api.GET("/tables");
      const plain = new RecordingClient({});
      await plain.client.api.POST("/tables", { body: { name: "x" } });
      expect([sent()[0]?.redirect, plain.sent()[0]?.redirect]).toEqual(["follow", "follow"]);
    });
  });
});
