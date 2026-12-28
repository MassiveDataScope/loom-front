import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ApiError, AuthChallenge } from "../../../src/core";

const STEP_UP =
  'Bearer error="insufficient_user_authentication", error_description="Sign in again, please", max_age="300", acr_values="urn:mfa urn:x"';

describe("AuthChallenge", () => {
  const summaryOf = (header: string) => {
    const challenge = AuthChallenge.from(header);
    return {
      refused: challenge.isCredentialRefused,
      confirm: challenge.isConfirmationRequired,
      maxAge: challenge.maxAgeSeconds,
      acr: challenge.acrValues,
    };
  };

  it.each([["Bearer"], ['ApiKey header="X-API-Key"'], [""], ["Basic realm=x"]])("reads %j as neither", (header) => {
    expect(summaryOf(header)).toEqual({ refused: false, confirm: false, maxAge: undefined, acr: [] });
  });

  it.each([
    'Bearer error="invalid_token"',
    "bEARER ERROR=invalid_token",
    'Bearer realm="a, b", Error = "invalid_token"',
    'ApiKey header="X-API-Key", Bearer error="invalid_token"',
    'Bearer error="invalid_token", ApiKey header="X-API-Key"',
    'Bearer, Negotiate abc==, Bearer error="invalid_token"',
    'Bearer error="invalid\\_token"',
  ])("reads a refused credential in %j", (header) => {
    expect(summaryOf(header).refused).toBe(true);
  });

  it("reads a step-up demand (RFC 9470)", () => {
    expect(summaryOf(STEP_UP)).toEqual({ refused: false, confirm: true, maxAge: 300, acr: ["urn:mfa", "urn:x"] });
  });

  it.each([
    'Bearer error_description="error=\\"invalid_token\\""',
    'Bearer realm="x, error=invalid_token"',
    'Bearer realm="\\", error=invalid_token, \\""',
    'ApiKey error="invalid_token"',
    'Bearer error="INVALID_TOKEN"',
    'Bearer error="invalid_token_x"',
    'Bearer error="invalid_token',
    "error=invalid_token",
    "Bearer x, error_uri=invalid_token",
  ])("does not read a refused credential in %j", (header) => {
    expect(summaryOf(header).refused).toBe(false);
  });

  it.each(['max_age="-1"', 'max_age="1e3"', 'max_age=""', `max_age="${"9".repeat(30)}"`])("ignores %s", (param) => {
    expect(summaryOf(`Bearer error="insufficient_user_authentication", ${param}`).maxAge).toBeUndefined();
  });

  it("keeps no description, through JSON or own properties", () => {
    const challenge = AuthChallenge.from(STEP_UP);
    const everything = JSON.stringify(challenge) + JSON.stringify(Object.entries(challenge));
    expect(everything).not.toContain("Sign in again");
    expect(Object.keys(challenge).sort()).toEqual([
      "acrValues",
      "isConfirmationRequired",
      "isCredentialRefused",
      "maxAgeSeconds",
    ]);
    expect(Object.isFrozen(challenge)).toBe(true);
    expect(Object.isFrozen(challenge.acrValues)).toBe(true);
  });

  it("never throws on any text", () => {
    fc.assert(fc.property(fc.string(), (header) => void AuthChallenge.from(header)));
  });

  it.each([
    ['"', 200_000],
    ['\\"', 100_000],
    ['a="', 100_000],
    [",", 200_000],
    ["a ", 100_000],
    ["=", 200_000],
  ])("reads very long input of %j in linear time", (unit, times) => {
    const started = performance.now();
    AuthChallenge.from(`Bearer ${unit.repeat(times)}`);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe("ApiError.challenge", () => {
  const body = (code: string) => ({ detail: { code, message: "m" } });
  const errorFor = (status: number, code: string, header: string | null = null) =>
    ApiError.fromLoomBody(status, body(code), undefined, AuthChallenge.fromUnauthorized(header, body(code)));

  it("carries the challenge of a 401", () => {
    const error = errorFor(401, "x", 'Bearer error="invalid_token"');
    expect(error.challenge?.isCredentialRefused).toBe(true);
    expect(error.isSessionRefusal).toBe(true);
  });

  it("has none for another status", () => {
    const error = errorFor(403, "x", 'Bearer error="invalid_token"');
    expect(error.challenge).toBeUndefined();
    expect(error.isSessionRefusal).toBe(false);
  });

  it("has none when neither header nor code says anything", () => {
    expect(errorFor(401, "x").challenge).toBeUndefined();
  });

  it("takes the body's code as step-up when CORS hides the header", () => {
    const error = errorFor(401, "insufficient_authentication");
    expect(error.challenge?.isConfirmationRequired).toBe(true);
    expect(error.isSessionRefusal).toBe(false);
  });

  it("is no refusal for that code even when nobody read a challenge", () => {
    expect(ApiError.fromLoomBody(401, body("insufficient_authentication")).isSessionRefusal).toBe(false);
  });

  it("lets the body's code win over a header that only refuses the credential", () => {
    const error = errorFor(401, "insufficient_authentication", 'Bearer error="invalid_token"');
    expect(error.challenge?.isConfirmationRequired).toBe(true);
  });

  it("describes the end of a session as final", () => {
    const error = ApiError.fromSessionEnd();
    expect(error).toMatchObject({ code: "session_ended", status: 0, isRetryable: false });
  });
});
