// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoomClient } from "../../../src/http";
import { CSRF, TOKEN, RecordingClient, csrfSource, tokenSource } from "./client-doubles";
import type { Paths } from "./paths";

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

function relativeClient(baseUrl = "/api/v1") {
  return new RecordingClient({ baseUrl, tokenSource, csrf: { source: csrfSource } });
}

describe("LoomClient with a relative baseUrl, as in a same-origin BFF", () => {
  beforeEach(() => vi.stubGlobal("Request", BrowserRequest));
  afterEach(() => vi.unstubAllGlobals());

  it("resolves the base against the page and sends the credential to the page's origin", async () => {
    const { client, sent } = relativeClient();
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
    const { client, sent } = relativeClient();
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
