import { describe, expect, it, vi } from "vitest";
import { ApiError, type CsrfTokenSource, type TokenSource } from "../../../src/core";
import { LoomClient, type LoomClientOptions } from "../../../src/http";
import type { Paths } from "./paths";

const TOKEN = "secret-bearer-token";
const CSRF = "secret-csrf-token";
const BASE_URL = "http://api.test/api/v1";

const tokenSource: TokenSource = { loadToken: async () => TOKEN };
const csrfSource: CsrfTokenSource = { loadCsrfToken: () => CSRF };

function clientWith(options: Partial<LoomClientOptions> = {}, answer: () => Response | Promise<Response> = () => Response.json({})) {
  const fetchMock = vi.fn<(input: Request) => Promise<Response>>(async () => answer());
  const client = new LoomClient<Paths>({ baseUrl: BASE_URL, fetch: fetchMock, ...options });
  return { client, sent: () => fetchMock.mock.calls.map(([request]) => request) };
}

describe("LoomClient security (architecture §4.5, FR-023 to FR-026)", () => {
  describe("the credential only travels to the configured origin, compared with WHATWG URL", () => {
    it("sends it to the API's own origin", async () => {
      const { client, sent } = clientWith({ tokenSource });
      await client.api.GET("/tables");
      expect(sent()[0]?.headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    });

    it("never sends a request to a URL disguised with userinfo (the Fetch standard refuses to build it)", async () => {
      const { client, sent } = clientWith({ tokenSource, csrf: { source: csrfSource } });
      await expect(client.api.POST("/tables", { baseUrl: "http://api.test@evil.example", body: { name: "x" } })).rejects.toThrow(
        TypeError,
      );
      expect(sent()).toEqual([]);
    });

    it.each([
      "http://evil.example",
      "http://api.test.evil.example",
      "http://api.test:8080",
      "https://api.test",
    ])("sends no credential nor CSRF token to %s", async (otherBaseUrl) => {
      const { client, sent } = clientWith({ tokenSource, csrf: { source: csrfSource } });
      await client.api.POST("/tables", { baseUrl: otherBaseUrl, body: { name: "x" } });

      const request = sent()[0];
      expect(request?.headers.get("authorization")).toBeNull();
      expect(request?.headers.get("x-csrf-token")).toBeNull();
    });

    it("never puts the token in a URL", async () => {
      const { client, sent } = clientWith({ tokenSource });
      await client.api.GET("/tables");
      await client.api.POST("/tables", { body: { name: "x" } });
      expect(sent().map((request) => request.url).join(" ")).not.toContain(TOKEN);
    });
  });

  describe("redirects", () => {
    it("refuses to follow a redirect when the request carries a credential", async () => {
      const { client, sent } = clientWith({ tokenSource });
      await client.api.GET("/tables");
      expect(sent()[0]?.redirect).toBe("error");
    });

    it("leaves the browser default without a credential", async () => {
      const { client, sent } = clientWith();
      await client.api.GET("/tables");
      expect(sent()[0]?.redirect).toBe("follow");
    });

    it("turns a refused redirect into a network ApiError that does not carry the token", async () => {
      const { client } = clientWith({ tokenSource }, () => Promise.reject(new TypeError("fetch failed: unexpected redirect")));
      const failure = await client.api.GET("/tables").catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(ApiError);
      expect(failure).toMatchObject({ code: "network_error", status: 0 });
      expect(JSON.stringify(failure) + String((failure as Error).message)).not.toContain(TOKEN);
    });
  });

  describe("credentials mode", () => {
    it("sends cookies to the same origin only by default", async () => {
      const { client, sent } = clientWith();
      await client.api.GET("/tables");
      expect(sent()[0]?.credentials).toBe("same-origin");
    });

    it("includes cookies cross-origin only when asked", async () => {
      const { client, sent } = clientWith({ credentials: "include" });
      await client.api.GET("/tables");
      expect(sent()[0]?.credentials).toBe("include");
    });
  });

  describe("CSRF double submit, BFF mode only", () => {
    it.each(["POST", "PUT", "PATCH", "DELETE"] as const)("sends the token on %s", async (method) => {
      const { client, sent } = clientWith({ csrf: { source: csrfSource } });
      const call = {
        POST: () => client.api.POST("/tables", { body: { name: "x" } }),
        PUT: () => client.api.PUT("/tables", { body: { name: "x" } }),
        PATCH: () => client.api.PATCH("/tables", { body: { name: "x" } }),
        DELETE: () => client.api.DELETE("/tables"),
      } satisfies Record<typeof method, () => Promise<unknown>>;

      await call[method]();
      expect(sent()[0]?.headers.get("x-csrf-token")).toBe(CSRF);
    });

    it.each(["GET", "HEAD"] as const)("does not send it on %s", async (method) => {
      const { client, sent } = clientWith({ csrf: { source: csrfSource } });
      if (method === "GET") await client.api.GET("/tables");
      else await client.api.HEAD("/tables");
      expect(sent()[0]?.headers.get("x-csrf-token")).toBeNull();
    });

    it("uses the configured header name", async () => {
      const { client, sent } = clientWith({ csrf: { source: csrfSource, headerName: "X-XSRF-TOKEN" } });
      await client.api.POST("/tables", { body: { name: "x" } });
      expect(sent()[0]?.headers.get("x-xsrf-token")).toBe(CSRF);
    });

    it("sends the request without the header when there is no token", async () => {
      const { client, sent } = clientWith({ csrf: { source: { loadCsrfToken: () => null } } });
      await client.api.POST("/tables", { body: { name: "x" } });
      expect(sent()[0]?.headers.get("x-csrf-token")).toBeNull();
    });

    it("adds no CSRF nor custom header in bearer mode, so the API's CORS needs nothing extra", async () => {
      const { client, sent } = clientWith({ tokenSource });
      await client.api.POST("/tables", { body: { name: "x" } });

      const names = [...(sent()[0]?.headers.keys() ?? [])];
      expect(names.sort()).toEqual(["authorization", "content-type"]);
    });

    it("adds no authorization header without a TokenSource", async () => {
      const { client, sent } = clientWith({ csrf: { source: csrfSource } });
      await client.api.GET("/tables");
      expect(sent()[0]?.headers.get("authorization")).toBeNull();
    });
  });

  describe("errors carry no secrets", () => {
    it.each([401, 403, 500])("a %i ApiError holds neither the token nor the CSRF token", async (status) => {
      const { client } = clientWith({ tokenSource, csrf: { source: csrfSource } }, () =>
        Response.json({ detail: { code: "refused", message: "Refused", trace_id: "t-1" } }, { status }),
      );
      const failure = (await client.api.POST("/tables", { body: { name: "x" } }).catch((error: unknown) => error)) as ApiError;

      const exposed = [failure.message, JSON.stringify(failure.fields), String(failure.cause ?? ""), JSON.stringify(failure)].join(" ");
      expect(exposed).not.toContain(TOKEN);
      expect(exposed).not.toContain(CSRF);
    });

    it("fails with credentials_unavailable, without the cause and without sending anything, when the TokenSource fails", async () => {
      const failing: TokenSource = { loadToken: async () => Promise.reject(new Error(`refresh failed for ${TOKEN}`)) };
      const { client, sent } = clientWith({ tokenSource: failing });

      const failure = (await client.api.GET("/tables").catch((error: unknown) => error)) as ApiError;

      expect(failure).toBeInstanceOf(ApiError);
      expect(failure).toMatchObject({ code: "credentials_unavailable", status: 0, isRetryable: false });
      expect(failure.cause).toBeUndefined();
      expect(failure.message).not.toContain(TOKEN);
      expect(sent()).toEqual([]);
    });
  });
});
