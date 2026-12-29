import { describe, expect, it } from "vitest";
import { ApiError } from "../../../src/core";
import { ReconnectPolicy } from "../../../src/live/reconnect-policy";

const HOUR_MS = 3_600_000;

describe("ReconnectPolicy", () => {
  it("doubles the cap from 1 s up to 30 s", () => {
    const policy = new ReconnectPolicy({ random: () => 0.5 });

    const delays = Array.from({ length: 8 }, () => policy.nextDelayMs());

    expect(delays).toEqual([500, 1_000, 2_000, 4_000, 8_000, 15_000, 15_000, 15_000]);
  });

  it("stays in [0, cap)", () => {
    expect(new ReconnectPolicy({ random: () => 0 }).nextDelayMs()).toBe(0);
    expect(new ReconnectPolicy({ random: () => 0.999_999 }).nextDelayMs()).toBeLessThan(1_000);
  });

  it("uses Math.random by default", () => {
    const delayMs = new ReconnectPolicy().nextDelayMs();

    expect(delayMs).toBeGreaterThanOrEqual(0);
    expect(delayMs).toBeLessThan(1_000);
  });

  it("takes the requested wait as a minimum", () => {
    const policy = new ReconnectPolicy({ random: () => 0.5 });

    expect(policy.nextDelayMs(10_000)).toBe(10_000);
    expect(policy.nextDelayMs(100)).toBe(1_000);
  });

  it("bounds a requested wait to an hour", () => {
    const policy = new ReconnectPolicy({ random: () => 0 });

    expect(policy.nextDelayMs(1e12)).toBe(HOUR_MS);
    expect(policy.nextDelayMs(Number.POSITIVE_INFINITY)).toBe(HOUR_MS);
    expect(policy.nextDelayMs(Number.NaN)).toBe(0);
  });

  it("starts over after reset", () => {
    const policy = new ReconnectPolicy({ random: () => 0.5 });
    policy.nextDelayMs();
    policy.nextDelayMs();

    policy.reset();

    expect(policy.nextDelayMs()).toBe(500);
  });

  it.each([408, 425, 429, 500, 502, 503, 599])("retries status %i", (status) => {
    const error = new ApiError({ status, code: `http_${status}`, message: "no" });

    expect(new ReconnectPolicy().mayRetry(error)).toBe(true);
  });

  it("retries a network failure", () => {
    expect(new ReconnectPolicy().mayRetry(ApiError.fromNetworkFailure(new Error("down")))).toBe(true);
  });

  it("retries a request that ran out of time", () => {
    expect(new ReconnectPolicy().mayRetry(ApiError.fromTimeout())).toBe(true);
  });

  it.each([0, 200, 301, 400, 401, 403, 404, 409, 422, 600])("does not retry status %i", (status) => {
    const error = new ApiError({ status, code: "credentials_unavailable", message: "no", isRetryable: true });

    expect(new ReconnectPolicy().mayRetry(error)).toBe(false);
  });
});
