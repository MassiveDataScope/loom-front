// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CsrfTokenSource, TokenSource } from "../../../src/core";
import { LoomClient } from "../../../src/http";
import type { Paths } from "./paths";

const TOKEN = "secret-bearer-token";
const CSRF = "secret-csrf-token";
const tokenSource: TokenSource = { loadToken: async () => TOKEN };
const csrfSource: CsrfTokenSource = { loadCsrfToken: () => CSRF };

/**
 * Node's `Request` refuses relative URLs even under jsdom. A browser resolves them against the page with the
 * same WHATWG URL parser, which is what this stand-in does, so the disguised URLs behind CVE-2025-66035 can be
 * reproduced as a browser would build them.
 */
class BrowserRequest extends Request {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(typeof input === "string" ? new URL(input, globalThis.location.href) : input, init);
  }
}

function clientWith(baseUrl = "/api/v1") {
  const fetchMock = vi.fn<(input: Request) => Promise<Response>>(async () => Response.json({}));
  const client = new LoomClient<Paths>({ baseUrl, tokenSource, csrf: { source: csrfSource }, fetch: fetchMock });
  return { client, sent: () => fetchMock.mock.calls.map(([request]) => request) };
}

describe("LoomClient with a relative baseUrl, as in a same-origin BFF", () => {
  beforeEach(() => vi.stubGlobal("Request", BrowserRequest));
  afterEach(() => vi.unstubAllGlobals());

  it("resolves the base against the page and sends the credential to the page's origin", async () => {
    const { client, sent } = clientWith();
    await client.api.POST("/tables", { body: { name: "x" } });

    const request = sent()[0];
    expect(request?.url).toBe(`${globalThis.location.origin}/api/v1/tables`);
    expect(request?.headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(request?.headers.get("x-csrf-token")).toBe(CSRF);
  });

  it.each([
    ["a protocol-relative URL", "//evil.example"],
    ["a backslash read as a slash", "/\\evil.example"],
    ["a control character the parser strips", "/\t/evil.example"],
    ["a newline the parser strips", "/\n/evil.example"],
  ])("sends neither credential nor CSRF token to %s (%j)", async (_case, disguisedBaseUrl) => {
    const { client, sent } = clientWith();
    await client.api.POST("/tables", { baseUrl: disguisedBaseUrl, body: { name: "x" } });

    const request = sent()[0];
    expect(new URL(request?.url ?? "").host).toBe("evil.example");
    expect(request?.headers.get("authorization")).toBeNull();
    expect(request?.headers.get("x-csrf-token")).toBeNull();
  });
});

describe("LoomClient outside a browser", () => {
  it("refuses a relative baseUrl with a clear error", () => {
    vi.stubGlobal("location", undefined);
    try {
      expect(() => new LoomClient<Paths>({ baseUrl: "/api/v1" })).toThrow(/absolute baseUrl outside a browser/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
