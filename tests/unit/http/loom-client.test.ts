import { describe, expect, it, vi } from "vitest";
import { ApiError, type TokenSource } from "../../../src/core";
import { LoomClient } from "../../../src/http";
import { RecordingClient, TOKEN, tokenSource } from "./client-doubles";
import type { Paths } from "./paths";

function recordingFetch(answer: () => Response | Promise<Response> = () => Response.json({ tables: ["orders"] })) {
  return vi.fn<(input: Request) => Promise<Response>>(async () => answer());
}

describe("LoomClient", () => {
  it("returns typed data and sends requests under the base URL", async () => {
    const fetchMock = recordingFetch();
    const client = new LoomClient<Paths>({ baseUrl: "http://api.test/api/v1", fetch: fetchMock });

    const { data } = await client.api.GET("/tables");

    expect(data?.tables).toEqual(["orders"]);
    expect(fetchMock.mock.calls[0]?.[0].url).toBe("http://api.test/api/v1/tables");
  });

  it("throws a normalised ApiError for any non-2xx response", async () => {
    const client = new LoomClient<Paths>({
      baseUrl: "http://api.test",
      fetch: async () =>
        Response.json({ detail: { code: "not_found", message: "Nope", trace_id: "t-9" } }, { status: 404 }),
    });

    const failure = await client.api.GET("/tables").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status: 404, code: "not_found", traceId: "t-9" });
  });

  it("turns network failures into ApiError but lets aborts through untouched", async () => {
    const offline = new LoomClient<Paths>({
      baseUrl: "http://api.test",
      fetch: async () => Promise.reject(new TypeError("fetch failed")),
    });
    await expect(offline.api.GET("/tables")).rejects.toMatchObject({
      name: "ApiError",
      code: "network_error",
      status: 0,
    });

    const aborted = new LoomClient<Paths>({
      baseUrl: "http://api.test",
      fetch: async () => Promise.reject(new DOMException("The operation was aborted", "AbortError")),
    });
    await expect(aborted.api.GET("/tables")).rejects.toMatchObject({ name: "AbortError" });
  });

  it.each([
    ["a timeout's", new DOMException("The operation timed out", "TimeoutError")],
    ["an error of the caller's", new Error("left the screen")],
  ])("rethrows the caller's abort untouched when its reason is %s", async (_case, reason) => {
    const caller = new AbortController();
    const { client } = new RecordingClient({}, () => {
      caller.abort(reason);
      return Promise.reject(reason);
    });

    const call = client.api.GET("/tables", { signal: caller.signal });

    await expect(call).rejects.toBe(reason);
  });

  it("rethrows the caller's reason when fetch fails an aborted request with an error of its own", async () => {
    const caller = new AbortController();
    const reason = new Error("left the screen");
    const { client } = new RecordingClient({}, () => {
      caller.abort(reason);
      return Promise.reject(new TypeError("engine"));
    });

    const call = client.api.GET("/tables", { signal: caller.signal });

    await expect(call).rejects.toBe(reason);
  });

  it("hands back the untouched response for streamed bodies", async () => {
    const client = new LoomClient<Paths>({
      baseUrl: "http://api.test",
      fetch: async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "x-query-id": "q-7" } }),
    });

    const { response } = await client.api.POST("/queries", { body: { sql: "select 1" }, parseAs: "stream" });

    expect(response.headers.get("x-query-id")).toBe("q-7");
    expect(response.bodyUsed).toBe(false);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("sends the body of a request unchanged", async () => {
    const fetchMock = recordingFetch(() => Response.json({ name: "orders" }));
    const client = new LoomClient<Paths>({ baseUrl: "http://api.test", fetch: fetchMock });

    await client.api.POST("/tables", { body: { name: "orders" } });

    const request = fetchMock.mock.calls[0]?.[0];
    expect(request?.method).toBe("POST");
    expect(await request?.json()).toEqual({ name: "orders" });
  });

  it("sends a FormData as multipart, with its boundary, the file's name and the credential", async () => {
    const { client, sent } = new RecordingClient({ tokenSource });
    const form = new FormData();
    form.append("passengers", new File(["name\nAna\n"], "list.csv", { type: "text/csv" }));

    await client.api.POST("/uploads", { body: form as unknown as { passengers: string } });

    const [request] = sent();
    expect(request?.headers.get("content-type")).toMatch(/^multipart\/form-data; boundary=\S+$/);
    expect(request?.headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    const body = await request!.text();
    expect(body).toContain('name="passengers"; filename="list.csv"');
    expect(body).toContain("Content-Type: text/csv");
    expect(body).toContain("name\nAna\n");
  });

  // As docs/forms.md says: no cast, and the typed body is never sent.
  it("sends the FormData its bodySerializer gives in place of the typed body", async () => {
    const { client, sent } = new RecordingClient({ tokenSource });
    const form = new FormData();
    form.append("passengers", new File(["name\nAna\n"], "list.csv", { type: "text/csv" }));

    await client.api.POST("/uploads", { body: { passengers: "" }, bodySerializer: () => form });

    const [request] = sent();
    expect(request?.headers.get("content-type")).toMatch(/^multipart\/form-data; boundary=\S+$/);
    expect(await request!.text()).toContain('name="passengers"; filename="list.csv"');
  });

  it("sends the token of its TokenSource, asked on every request", async () => {
    const tokens = ["first", "renewed"];
    const tokenSource: TokenSource = { loadToken: vi.fn(async () => tokens.shift() ?? null) };
    const fetchMock = recordingFetch();
    const client = new LoomClient<Paths>({ baseUrl: "http://api.test", tokenSource, fetch: fetchMock });

    await client.api.GET("/tables");
    await client.api.GET("/tables");
    await client.api.GET("/tables");

    const authorizations = fetchMock.mock.calls.map(([request]) => request.headers.get("authorization"));
    expect(authorizations).toEqual(["Bearer first", "Bearer renewed", null]);
    expect(tokenSource.loadToken).toHaveBeenCalledTimes(3);
  });
});
