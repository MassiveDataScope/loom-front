import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../src/core";
import { CookieSessionGateway, type CookieSessionCalls } from "../../../src/session";

describe("CookieSessionGateway", () => {
  const signal = () => new AbortController().signal;

  const gatewayOver = (loadAccount: () => Promise<null>) =>
    new CookieSessionGateway({ loadAccount, signOut: async () => undefined });

  it("renews by reading the account again, with the signal it is given", async () => {
    const loadAccount = vi.fn<CookieSessionCalls["loadAccount"]>(async () => ({ id: "u-1", name: "Ada", roles: [] }));
    const gateway = new CookieSessionGateway({ loadAccount, signOut: async () => undefined });
    const own = signal();
    await expect(gateway.renew(own, "u-1")).resolves.toBe("renewed");
    expect(loadAccount).toHaveBeenCalledExactlyOnceWith(own);
  });

  it.each([429, 500, 503, 403])("passes a %i on: it says nothing about the session", async (status) => {
    const failure = ApiError.fromLoomBody(status, undefined);
    const gateway = gatewayOver(() => Promise.reject(failure));
    await expect(gateway.renew(signal(), "u-1")).rejects.toBe(failure);
    await expect(gateway.loadAccount(signal())).rejects.toBe(failure);
  });

  it("does not take a demand to confirm identity for the end of the session", async () => {
    const failure = ApiError.fromLoomBody(401, { detail: { code: "insufficient_authentication" } });
    await expect(gatewayOver(() => Promise.reject(failure)).renew(signal(), "u-1")).rejects.toBe(failure);
  });

  it("drops an error of the product's own, which may quote a credential", async () => {
    const gateway = gatewayOver(() => Promise.reject(new Error("cookie session=abc refused")));
    const failure = await gateway.loadAccount(signal()).catch((error: unknown) => error);
    expect(failure).toMatchObject({ name: "ApiError", code: "network_error" });
    expect((failure as Error).cause).toBeUndefined();
    expect((failure as Error).message).not.toContain("abc");
  });
});
