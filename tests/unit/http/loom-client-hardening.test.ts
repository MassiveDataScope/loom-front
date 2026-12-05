import { describe, expect, it } from "vitest";
import { ApiError, type TokenSource } from "../../../src/core";
import { LoomClient } from "../../../src/http";
import { CSRF, clientWith, csrfSource } from "./client-doubles";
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
      const { client, sent } = clientWith({ csrf: { source: csrfSource } }, noContent);
      const failure = await failureOf(client.api.DELETE("/queries/{id}", { params: { path: { id } } }));
      expect(failure.code).toBe("invalid_path_parameter");
      expect(sent()).toEqual([]);
    });

    it.each(["q-1", "a.b", "..x", "a/../b", "%2e%2e", ".%2E"])("encodes and sends %j inside its own segment", async (id) => {
      const { client, sent } = clientWith({}, noContent);
      await client.api.DELETE("/queries/{id}", { params: { path: { id } } });
      expect(new URL(sent()[0]?.url ?? "").pathname).toBe(`/api/v1/queries/${encodeURIComponent(id)}`);
    });
  });

  it("refuses to follow a redirect when only the CSRF token is attached", async () => {
    const { client, sent } = clientWith({ csrf: { source: csrfSource } });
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

  describe("a malformed credential is never set as a header", () => {
    it.each(["has space", "line\nbreak", "nul\u0000", "ü"])("refuses the bearer token %j", async (token) => {
      const tokenSource: TokenSource = { loadToken: async () => token };
      const { client, sent } = clientWith({ tokenSource });
      const failure = await failureOf(client.api.GET("/tables"));
      expect(failure.code).toBe("credentials_unavailable");
      expect(failure.message).not.toContain(token);
      expect(sent()).toEqual([]);
    });

    it("accepts the RFC 6750 b64token alphabet", async () => {
      const token = "aZ09-._~+/abc==";
      const { client, sent } = clientWith({ tokenSource: { loadToken: async () => token } });
      await client.api.GET("/tables");
      expect(sent()[0]?.headers.get("authorization")).toBe(`Bearer ${token}`);
    });

    it.each(["has space", "line\r\nbreak"])("refuses the CSRF token %j", async (token) => {
      const { client, sent } = clientWith({ csrf: { source: { loadCsrfToken: () => token } } });
      const failure = await failureOf(client.api.POST("/tables", { body: { name: "x" } }));
      expect(failure.code).toBe("credentials_unavailable");
      expect(sent()).toEqual([]);
    });
  });
});
