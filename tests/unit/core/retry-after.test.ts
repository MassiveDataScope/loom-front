import { describe, expect, it, vi } from "vitest";
import { RetryAfterHeader } from "../../../src/core/retry-after.js";

const NOW = Date.parse("Sat, 05 Dec 2026 10:00:00 GMT");

describe("RetryAfterHeader", () => {
  const secondsOf = (value: string | null, now = NOW) => new RetryAfterHeader(value).secondsAfter(() => now);

  it.each([
    ["0", 0],
    ["7", 7],
    ["007", 7],
    ["99999999999", 99_999_999_999],
  ])("reads delay-seconds %j as they are, with no cap", (value, seconds) => {
    expect(secondsOf(value)).toBe(seconds);
  });

  it("measures an HTTP date from the clock, unrounded", () => {
    expect(secondsOf("Sat, 05 Dec 2026 10:00:30 GMT")).toBe(30);
    expect(secondsOf("Sat, 05 Dec 2026 10:00:30 GMT", NOW + 250)).toBe(29.75);
  });

  it("answers 0 for a date already past", () => {
    expect(secondsOf("Sat, 05 Dec 2026 09:00:00 GMT")).toBe(0);
  });

  it.each([null, "", " ", "soon", "-1", "+5", "1.5", "1e3", "0x10", "Saturday, 05-Dec-26 10:00:00 GMT"])(
    "ignores %j",
    (value) => {
      expect(secondsOf(value)).toBeUndefined();
    },
  );

  it("ignores a date in the right form that names no instant", () => {
    expect(secondsOf("Sat, 05 Foo 2026 10:00:00 GMT")).toBeUndefined();
  });

  it("reads the clock only for a date", () => {
    const now = vi.fn(() => NOW);

    new RetryAfterHeader("7").secondsAfter(now);
    new RetryAfterHeader("soon").secondsAfter(now);

    expect(now).not.toHaveBeenCalled();
  });
});
