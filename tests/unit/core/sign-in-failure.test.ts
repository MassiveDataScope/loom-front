import { describe, expect, it } from "vitest";
import { ApiError, SignInFailure } from "../../../src/core";
import { SIGN_IN_FAILURES } from "../../../src/core/sign-in-failure";

const SECRET = "account locked for ada@example.test";

describe("SignInFailure", () => {
  const refusal = (status: number, retryAfterSeconds?: number) =>
    ApiError.fromLoomBody(
      status,
      { detail: { code: SECRET, message: SECRET, reason: SECRET, hint: SECRET } },
      retryAfterSeconds,
    );

  it("has four kinds", () => {
    expect(SIGN_IN_FAILURES).toEqual(["rejected", "too_many_attempts", "unavailable", "offline"]);
  });

  it.each([400, 401, 403, 404, 409, 422, 423])("calls a %i rejected, whatever it says", (status) => {
    expect(SignInFailure.from(refusal(status)).kind).toBe("rejected");
  });

  it("asks to wait on a 429, keeping only the wait", () => {
    expect(SignInFailure.from(refusal(429, 30))).toMatchObject({ kind: "too_many_attempts", retryAfterSeconds: 30 });
  });

  it.each([500, 502, 503, 599])("calls a %i unavailable", (status) => {
    expect(SignInFailure.from(refusal(status, 9)).kind).toBe("unavailable");
    expect(SignInFailure.from(refusal(status, 9)).retryAfterSeconds).toBeUndefined();
  });

  it.each(["timeout", "unconfirmed"] as const)("calls a sign-in that got no answer (%s) offline", (code) => {
    expect(SignInFailure.from(ApiError.fromClientFailure(code, SECRET)).kind).toBe("offline");
  });

  it("calls a network failure offline", () => {
    expect(SignInFailure.from(ApiError.fromNetworkFailure(new TypeError(SECRET))).kind).toBe("offline");
  });

  it.each([new Error(SECRET), SECRET, null, undefined, { status: 429 }])("calls %o rejected", (error) => {
    expect(SignInFailure.from(error).kind).toBe("rejected");
  });

  it.each([refusal(401), refusal(429, 5), ApiError.fromNetworkFailure(new Error(SECRET))])(
    "keeps nothing of the original",
    (original) => {
      const failure = SignInFailure.from(original);
      const own = Object.getOwnPropertyNames(failure).map((name) => Reflect.get(failure, name));
      expect(JSON.stringify(failure) + JSON.stringify(own) + String(failure)).not.toContain(SECRET);
      expect(
        Object.getOwnPropertyNames(failure).filter((name) => !["kind", "retryAfterSeconds"].includes(name)),
      ).toEqual([]);
      expect(failure).not.toBeInstanceOf(Error);
    },
  );

  describe("after coming back from a provider", () => {
    it.each(["rejected", "unavailable"] as const)("reads %s", (kind) => {
      expect(SignInFailure.fromRedirect(kind)?.kind).toBe(kind);
    });

    it.each([null, undefined, ""])("is no failure when the address says %o", (value) => {
      expect(SignInFailure.fromRedirect(value)).toBeNull();
    });

    it.each([SECRET, "too_many_attempts", "offline", "Rejected", "constructor"])(
      "calls %s rejected and keeps nothing of it",
      (value) => {
        const failure = SignInFailure.fromRedirect(value);
        expect(failure).toEqual(SignInFailure.from(refusal(401)));
        expect(failure).toBeInstanceOf(SignInFailure);
      },
    );
  });
});
