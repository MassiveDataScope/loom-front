import { describe, expect, it } from "vitest";
import { ApiError } from "../../../src/core/api-error";

describe("ApiError other constructors", () => {
  it("describes network failures as retryable errors without a status", () => {
    const cause = new TypeError("fetch failed");
    expect(ApiError.fromNetworkFailure(cause)).toMatchObject({
      status: 0,
      code: "network_error",
      isRetryable: true,
      cause,
    });
  });

  it("describes client failures as non-retryable errors without a status", () => {
    expect(ApiError.fromClientFailure("stream_incomplete", "Stream cut")).toMatchObject({
      status: 0,
      code: "stream_incomplete",
      message: "Stream cut",
      isRetryable: false,
    });
  });

  it("passes an ApiError through and wraps anything else with the fallback code", () => {
    const original = ApiError.fromClientFailure("over_budget", "y");
    expect(ApiError.from(original, "stream_error")).toBe(original);

    const wrapped = ApiError.from(new Error("boom"), "query_failed");
    expect(wrapped).toMatchObject({ status: 0, code: "query_failed", message: "boom", isRetryable: false });
    expect(ApiError.from("text", "query_failed")).toMatchObject({
      code: "query_failed",
      message: "Unexpected failure",
    });
  });
});
