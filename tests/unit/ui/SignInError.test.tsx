import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ApiError, SignInFailure } from "../../../src/core";
import { SignInError } from "../../../src/ui";

afterEach(cleanup);

const REJECTED = "We could not sign you in. Check your details and try again.";

const refusal = (status: number, detail: Record<string, unknown>) =>
  SignInFailure.from(ApiError.fromLoomBody(status, { detail }));

const announced = () =>
  screen
    .queryAllByRole("alert")
    .map((region) => region.textContent)
    .join("");

const SERVER_REFUSALS = [
  refusal(404, { code: "user_not_found", message: "No account for ana@example.com", trace_id: "t-1" }),
  refusal(401, { code: "bad_password", message: "Wrong password", violations: [{ field: "password", message: "no" }] }),
  refusal(423, { code: "account_locked", message: "Account locked", reason: "locked", missing: ["unlock"] }),
  refusal(403, { code: "account_disabled", message: "Account disabled", id: "ana", entity: "user" }),
];

describe("SignInError", () => {
  it("is byte for byte the same whatever the server said about a rejection", () => {
    const shown = SERVER_REFUSALS.map((failure) => {
      const view = render(<SignInError failure={failure} />);
      const result = { markup: view.container.innerHTML, announcement: announced() };
      view.unmount();
      return result;
    });

    expect(new Set(shown.map((result) => result.markup)).size).toBe(1);
    expect(new Set(shown.map((result) => result.announcement))).toEqual(new Set([REJECTED]));
    expect(shown[0]!.markup).not.toMatch(/password|locked|disabled|account|t-1|aria-invalid|aria-describedby/i);
  });

  it("keeps its live regions in the page, empty, while there is no failure", () => {
    render(<SignInError failure={null} />);
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    expect(announced()).toBe("");
  });

  it("writes into a region that was already there, so the first failure is announced", () => {
    const view = render(<SignInError failure={null} />);
    const regions = screen.getAllByRole("alert");
    view.rerender(<SignInError failure={refusal(401, {})} />);
    expect(regions.filter((region) => region.textContent === REJECTED)).toHaveLength(1);
  });

  it("announces the same failure again when it happens again, by filling the other region", () => {
    const view = render(<SignInError failure={null} />);
    const regions = screen.getAllByRole("alert");
    const holder = () => regions.findIndex((region) => region.textContent !== "");

    const holders = [refusal(401, {}), refusal(401, {}), refusal(401, {})].map((failure) => {
      view.rerender(<SignInError failure={failure} />);
      expect(announced()).toBe(REJECTED);
      return holder();
    });

    expect(holders[1]).not.toBe(holders[0]);
    expect(holders[2]).toBe(holders[0]);
  });

  it("stays still when the same object is drawn again", () => {
    const failure = refusal(401, {});
    const view = render(<SignInError failure={failure} />);
    const markup = view.container.innerHTML;
    view.rerender(<SignInError failure={failure} />);
    expect(view.container.innerHTML).toBe(markup);
  });

  it.each([
    [300, "Too many attempts. Wait 5 minutes and try again."],
    [61, "Too many attempts. Wait 2 minutes and try again."],
    [5, "Too many attempts. Wait 1 minute and try again."],
    [0, "Too many attempts. Wait a few minutes and try again."],
    [undefined, "Too many attempts. Wait a few minutes and try again."],
  ])("asks to wait after too many attempts (%s s)", (retryAfterSeconds, text) => {
    const error = new ApiError({ status: 429, code: "locked_out", message: "ana is locked", retryAfterSeconds });
    render(<SignInError failure={SignInFailure.from(error)} />);
    expect(announced()).toBe(text);
  });

  it.each([
    [SignInFailure.from(new ApiError({ status: 503, code: "x", message: "db down" })), /not available right now/],
    [SignInFailure.from(ApiError.fromNetworkFailure(new TypeError("boom"))), /could not reach the server/],
  ])("has its own text for what says nothing about the account", (failure, text) => {
    render(<SignInError failure={failure} />);
    expect(announced()).toMatch(text);
  });

  it("takes the product's words", () => {
    render(<SignInError failure={refusal(401, {})} labels={{ rejected: "No se ha podido entrar." }} />);
    expect(announced()).toBe("No se ha podido entrar.");
  });
});
