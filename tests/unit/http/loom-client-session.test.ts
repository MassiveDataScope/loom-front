import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type SessionGuard, type TokenSource } from "../../../src/core";
import { LoomClient, type LoomClientOptions } from "../../../src/http";
import { CookieSessionGateway, Session, TokenSessionGateway } from "../../../src/session";
import { CSRF, RecordingClient, csrfSource } from "./client-doubles";
import type { Paths } from "./paths";

const INVALID_TOKEN = 'Bearer error="invalid_token"';
const STEP_UP = 'Bearer error="insufficient_user_authentication", max_age="300"';

/** A guard the test drives by hand, which records what the client asks of it. */
class FakeGuard implements SessionGuard {
  epoch = 1;
  readonly refused: number[] = [];
  readonly reported: number[] = [];
  private controller = new AbortController();
  answer: () => Promise<boolean> = async () => true;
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
    if (isAlive) this.epoch++;
    else this.end();
    return isAlive;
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
    ["a 403", () => refusal(undefined, 403, "csrf_rejected")],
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
      hold();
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
});
