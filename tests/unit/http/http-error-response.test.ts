import { describe, expect, it } from "vitest";
import { HttpErrorResponse } from "../../../src/http/http-error-response";
import { ApiError } from "../../../src/core";

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

describe("HttpErrorResponse", () => {
  it("reads the loom envelope for a missing entity", async () => {
    const error = await new HttpErrorResponse(
      json(404, {
        detail: {
          code: "not_found",
          message: "Table orders not found",
          trace_id: "t-1",
          entity: "Table",
          id: "orders",
        },
      }),
    ).toApiError();
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      name: "ApiError",
      status: 404,
      code: "not_found",
      message: "Table orders not found",
      traceId: "t-1",
      entity: "Table",
      entityId: "orders",
      isRetryable: false,
      violations: [],
      fields: {},
    });
  });

  it("reads loom rule violations", async () => {
    const error = await new HttpErrorResponse(
      json(422, {
        detail: {
          code: "rule_violations",
          message: "Invalid",
          trace_id: "t-2",
          violations: [{ field: "sql", message: "too long" }, { bogus: 1 }],
        },
      }),
    ).toApiError();
    expect(error.violations).toMatchObject([{ field: "sql", message: "too long" }]);
  });

  it("reads the post-commit flag, the authentication status and a refusal's reason", async () => {
    expect(
      (
        await new HttpErrorResponse(
          json(500, { detail: { code: "post_commit_failure", message: "x", committed: true } }),
        ).toApiError()
      ).isCommitted,
    ).toBe(true);
    expect(
      (await new HttpErrorResponse(json(500, { detail: { code: "internal_error", message: "x" } })).toApiError())
        .isCommitted,
    ).toBeUndefined();
    expect(
      await new HttpErrorResponse(
        json(401, { detail: { code: "unauthenticated", message: "Login required" } }),
      ).toApiError(),
    ).toMatchObject({
      status: 401,
      code: "unauthenticated",
    });
    expect(
      await new HttpErrorResponse(
        json(403, { detail: { code: "forbidden", message: "No", reason: "missing_roles", missing: ["operator", 7] } }),
      ).toApiError(),
    ).toMatchObject({ status: 403, reason: "missing_roles", missing: ["operator"] });
  });

  it("keeps the public extra fields of the detail, and honours an explicit retryable", async () => {
    const wrapped = await new HttpErrorResponse(
      json(504, { detail: { code: "timeout", message: "Timed out", query_id: "q-2", retryable: false } }),
    ).toApiError();
    expect(wrapped).toMatchObject({
      code: "timeout",
      isRetryable: false,
      fields: { query_id: "q-2", retryable: false },
    });

    const explicit = await new HttpErrorResponse(
      json(400, { detail: { code: "busy", message: "Retry", retryable: true } }),
    ).toApiError();
    expect(explicit.isRetryable).toBe(true);
  });

  it("does not interpret a framework's own validation body: only the loom envelope", async () => {
    const error = await new HttpErrorResponse(
      json(422, {
        detail: [{ loc: ["body", "max_rows"], msg: "Input should be less than 100001", type: "less_than_equal" }],
      }),
    ).toApiError();
    expect(error).toMatchObject({
      status: 422,
      code: "http_422",
      message: "Request failed with status 422",
      violations: [],
    });
  });

  it("does not interpret a flat body outside the envelope", async () => {
    const flat = await new HttpErrorResponse(
      json(429, { code: "capacity", message: "Too many queries", query_id: "q-1" }, { "retry-after": "1" }),
    ).toApiError();
    expect(flat).toMatchObject({ code: "http_429", isRetryable: true, retryAfterSeconds: 1, fields: {} });
  });

  it("derives retryability from the status when the body does not say", async () => {
    expect(
      (await new HttpErrorResponse(json(503, { detail: { code: "storage", message: "S3 unavailable" } })).toApiError())
        .isRetryable,
    ).toBe(true);
    expect(
      (await new HttpErrorResponse(json(429, { detail: { code: "rate_limited", message: "Slow down" } })).toApiError())
        .isRetryable,
    ).toBe(true);
    expect(
      (await new HttpErrorResponse(json(500, { detail: { code: "internal_error", message: "x" } })).toApiError())
        .isRetryable,
    ).toBe(false);
  });

  it("reads Retry-After in seconds or as an HTTP date, and ignores an invalid one", async () => {
    const now = Date.parse("2026-12-05T10:00:00Z");
    const seconds = await new HttpErrorResponse(json(429, {}, { "retry-after": "7" }), now).toApiError();
    expect(seconds.retryAfterSeconds).toBe(7);

    const date = await new HttpErrorResponse(
      json(503, {}, { "retry-after": "Sat, 05 Dec 2026 10:00:30 GMT" }),
      now,
    ).toApiError();
    expect(date.retryAfterSeconds).toBe(30);

    const past = await new HttpErrorResponse(
      json(503, {}, { "retry-after": "Sat, 05 Dec 2026 09:00:00 GMT" }),
      now,
    ).toApiError();
    expect(past.retryAfterSeconds).toBe(0);

    const invalid = await new HttpErrorResponse(json(503, {}, { "retry-after": "soon" }), now).toApiError();
    expect(invalid.retryAfterSeconds).toBeUndefined();
  });

  it("never exposes or chokes on non-conforming bodies", async () => {
    const html = await new HttpErrorResponse(
      new Response("<html><h1>502 Bad Gateway</h1>secret-internal</html>", { status: 502 }),
    ).toApiError();
    expect(html).toMatchObject({ status: 502, code: "http_502", violations: [] });
    expect(html.message).not.toContain("secret-internal");

    expect(await new HttpErrorResponse(new Response(null, { status: 500 })).toApiError()).toMatchObject({
      code: "http_500",
    });
    expect(await new HttpErrorResponse(new Response("{not json", { status: 400 })).toApiError()).toMatchObject({
      code: "http_400",
    });
    expect(
      await new HttpErrorResponse(json(400, { detail: { code: 7, message: { nested: true } } })).toApiError(),
    ).toMatchObject({ code: "http_400" });
    expect(await new HttpErrorResponse(json(400, ["unexpected"])).toApiError()).toMatchObject({ code: "http_400" });
    expect(await new HttpErrorResponse(json(404, { detail: "Not Found" })).toApiError()).toMatchObject({
      code: "http_404",
      message: "Not Found",
    });
  });

  it("does not throw when the body cannot be read", async () => {
    const response = new Response("x", { status: 500 });
    await response.text();
    expect(await new HttpErrorResponse(response).toApiError()).toMatchObject({ status: 500, code: "http_500" });
  });
});

describe("ApiError bounds on untrusted responses (security review)", () => {
  it.each(["1.5", "1e3", "0x10", " ", "-1", "+5"])("ignores the malformed Retry-After %j", async (header) => {
    const response = new Response(null, { status: 503, headers: { "Retry-After": header } });
    expect((await new HttpErrorResponse(response).toApiError()).retryAfterSeconds).toBeUndefined();
  });

  it("caps Retry-After at one day, in seconds or as a date", async () => {
    const now = Date.parse("2026-01-01T00:00:00Z");
    const seconds = new Response(null, { status: 503, headers: { "Retry-After": "99999999999" } });
    const date = new Response(null, { status: 503, headers: { "Retry-After": "Fri, 01 Jan 2100 00:00:00 GMT" } });
    expect((await new HttpErrorResponse(seconds, now).toApiError()).retryAfterSeconds).toBe(86_400);
    expect((await new HttpErrorResponse(date, now).toApiError()).retryAfterSeconds).toBe(86_400);
  });

  it("stops reading an oversized error body and keeps only what the status says", async () => {
    let pulled = 0;
    const chunk = new TextEncoder().encode(" ".repeat(16 * 1024));
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(chunk);
      },
    });
    const failure = await new HttpErrorResponse(new Response(endless, { status: 500 })).toApiError();
    expect(failure).toMatchObject({ status: 500, code: "http_500" });
    expect(pulled).toBeLessThan(16);
  });

  it("reads no inherited key and copies no prototype key into the extra fields", async () => {
    const body = '{"detail":{"code":"x","message":"m","__proto__":{"polluted":true},"constructor":1,"query_id":"q"}}';
    const failure = await new HttpErrorResponse(new Response(body, { status: 400 })).toApiError();
    expect(Object.keys(failure.fields)).toEqual(["query_id"]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
