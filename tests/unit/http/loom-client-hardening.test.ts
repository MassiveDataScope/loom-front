import { describe, expect, it } from "vitest";
import { ApiError, type TokenSource } from "../../../src/core";
import { LoomClient } from "../../../src/http";
import { CSRF, RecordingClient, csrfSource } from "./client-doubles";
import type { Paths } from "./paths";

const noContent = () => new Response(null, { status: 204 });

async function failureOf(call: Promise<unknown>): Promise<ApiError> {
  const failure = await call.catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(ApiError);
  return failure as ApiError;
}

describe("LoomClient hardening (security review)", () => {
  describe("a path parameter cannot climb out of its route (client-side path traversal)", () => {
    it.each([".", ".."])("refuses %j and sends nothing", async (id) => {
      const { client, sent } = new RecordingClient({ csrf: { source: csrfSource } }, noContent);
      const failure = await failureOf(client.api.DELETE("/queries/{id}", { params: { path: { id } } }));
      expect(failure.code).toBe("invalid_path_parameter");
      expect(sent()).toEqual([]);
    });

    it.each(["q-1", "a.b", "..x", "a/../b", "%2e%2e", ".%2E"])(
      "encodes and sends %j inside its own segment",
      async (id) => {
        const { client, sent } = new RecordingClient({}, noContent);
        await client.api.DELETE("/queries/{id}", { params: { path: { id } } });
        expect(new URL(sent()[0]?.url ?? "").pathname).toBe(`/api/v1/queries/${encodeURIComponent(id)}`);
      },
    );
  });

  describe("an empty path parameter cannot drop its segment and reach the parent route", () => {
    it.each([
      ["an empty string", ""],
      ["an empty array", [] as unknown as string],
      ["an array with an empty item", [""] as unknown as string],
      ["an array with a hole", new Array<string>(1) as unknown as string],
      ["an array with an empty item among others", ["a", ""] as unknown as string],
    ])("refuses %s and sends nothing", async (_title, id) => {
      const { client, sent } = new RecordingClient({ csrf: { source: csrfSource } }, noContent);
      const failure = await failureOf(client.api.DELETE("/queries/{id}", { params: { path: { id } } }));
      expect(failure.code).toBe("invalid_path_parameter");
      expect(failure.message).toBe("A path parameter may not be empty");
      expect(sent()).toEqual([]);
    });
  });

  describe("an untyped path parameter cannot smuggle a route either (final review F1)", () => {
    it.each([{ "%2e%2e/%2e%2e/admin/users/7?": "" }, { "..\\..\\admin": "" }, { a: 1 }])(
      "refuses the object %j and sends nothing",
      async (value) => {
        const { client, sent } = new RecordingClient({ csrf: { source: csrfSource } }, noContent);
        const id = value as unknown as string;
        const failure = await failureOf(client.api.DELETE("/queries/{id}", { params: { path: { id } } }));
        expect(failure.code).toBe("invalid_path_parameter");
        expect(sent()).toEqual([]);
      },
    );

    it("still sends a numeric parameter", async () => {
      const { client, sent } = new RecordingClient({}, noContent);
      const id = 7 as unknown as string;
      await client.api.DELETE("/queries/{id}", { params: { path: { id } } });
      expect(new URL(sent()[0]?.url ?? "").pathname).toBe("/api/v1/queries/7");
    });
  });

  it("drops the cause when the CSRF source fails, as it does for the token source (final review F3)", async () => {
    const source = {
      loadCsrfToken: () => {
        throw new Error(`cookie ${CSRF} unreadable`);
      },
    };
    const { client, sent } = new RecordingClient({ csrf: { source } });
    const failure = await failureOf(client.api.POST("/tables", { body: { name: "x" } }));
    expect(failure.code).toBe("credentials_unavailable");
    expect(failure.cause).toBeUndefined();
    expect(failure.message).not.toContain(CSRF);
    expect(sent()).toEqual([]);
  });

  it("keeps the default CSRF header when headerName is passed as undefined (final review F4)", async () => {
    const { client, sent } = new RecordingClient({ csrf: { source: csrfSource, headerName: undefined } });
    await client.api.POST("/tables", { body: { name: "x" } });
    expect(sent()[0]?.headers.get("x-csrf-token")).toBe(CSRF);
    expect(sent()[0]?.headers.has("undefined")).toBe(false);
  });

  it.each(["Authorization", "X-CSRF-Token"])(
    "refuses to follow a redirect when the caller set %s itself (final review F7)",
    async (header) => {
      const { client, sent } = new RecordingClient();
      await client.api.GET("/tables", { headers: { [header]: "caller-value" } });
      expect(sent()[0]?.redirect).toBe("error");
    },
  );

  it("refuses to follow a redirect when only the CSRF token is attached", async () => {
    const { client, sent } = new RecordingClient({ csrf: { source: csrfSource } });
    await client.api.POST("/tables", { body: { name: "x" } });
    expect(sent()[0]?.headers.get("x-csrf-token")).toBe(CSRF);
    expect(sent()[0]?.redirect).toBe("error");
  });

  it.each(["file:///app/", "data:text/plain,api", "blob:http://api.test/1"])(
    "refuses a baseUrl without an http(s) origin: %s",
    (baseUrl) => {
      expect(() => new LoomClient<Paths>({ baseUrl })).toThrow(TypeError);
    },
  );

  it.each(["http://api.test/api/v1?tenant=1", "http://api.test/api/v1#x", "http://user:pw@api.test/api/v1"])(
    "refuses a baseUrl with a query, a fragment or userinfo: %s (final review F6)",
    (baseUrl) => {
      expect(() => new LoomClient<Paths>({ baseUrl })).toThrow(TypeError);
    },
  );

  describe("a malformed credential is never set as a header", () => {
    it.each(["has space", "line\nbreak", "nul\u0000", "ü"])("refuses the bearer token %j", async (token) => {
      const tokenSource: TokenSource = { loadToken: async () => token };
      const { client, sent } = new RecordingClient({ tokenSource });
      const failure = await failureOf(client.api.GET("/tables"));
      expect(failure.code).toBe("credentials_unavailable");
      expect(failure.message).not.toContain(token);
      expect(sent()).toEqual([]);
    });

    it("accepts the RFC 6750 b64token alphabet", async () => {
      const token = "aZ09-._~+/abc==";
      const { client, sent } = new RecordingClient({ tokenSource: { loadToken: async () => token } });
      await client.api.GET("/tables");
      expect(sent()[0]?.headers.get("authorization")).toBe(`Bearer ${token}`);
    });

    it.each(["has space", "line\r\nbreak"])("refuses the CSRF token %j", async (token) => {
      const { client, sent } = new RecordingClient({ csrf: { source: { loadCsrfToken: () => token } } });
      const failure = await failureOf(client.api.POST("/tables", { body: { name: "x" } }));
      expect(failure.code).toBe("credentials_unavailable");
      expect(sent()).toEqual([]);
    });
  });
});
