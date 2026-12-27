import { inspect } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../src/core";
import { TokenSessionGateway, type TokenSessionCalls } from "../../../src/session";

const ACCOUNT = { id: "u-1", name: "Ada", roles: [] };

/** A promise a test settles when it chooses. */
class Held<T> {
  resolve!: (value: T) => void;
  readonly promise = new Promise<T>((resolve) => {
    this.resolve = resolve;
  });
}

describe("TokenSessionGateway", () => {
  const signal = () => new AbortController().signal;

  /** A gateway over calls that answer at once, unless the test replaces one. */
  function gatewayWith(calls: Partial<TokenSessionCalls> = {}) {
    const all = {
      requestToken: vi.fn<TokenSessionCalls["requestToken"]>(async () => "secret-token"),
      loadAccount: vi.fn<TokenSessionCalls["loadAccount"]>(async () => ACCOUNT),
      signOut: vi.fn<TokenSessionCalls["signOut"]>(async () => undefined),
      ...calls,
    };
    return { gateway: new TokenSessionGateway(all), calls: all };
  }

  it("is a TokenSource with no token until one is needed", async () => {
    const { gateway, calls } = gatewayWith();
    await expect(gateway.loadToken()).resolves.toBeNull();
    expect(calls.requestToken).not.toHaveBeenCalled();
  });

  it("asks for a token before loading the account, once", async () => {
    const { gateway, calls } = gatewayWith();
    await gateway.loadAccount(signal());
    await gateway.loadAccount(signal());
    expect(calls.requestToken).toHaveBeenCalledOnce();
    await expect(gateway.loadToken()).resolves.toBe("secret-token");
  });

  it.each([
    ["null", async () => null],
    ["an empty token", async () => ""],
    ["a 401", () => Promise.reject(ApiError.fromLoomBody(401, undefined))],
  ])("answers false to a renewal the provider refuses with %s, and forgets the token", async (_title, refusal) => {
    const requestToken = vi.fn<(signal: AbortSignal) => Promise<string | null>>(async () => "secret-token");
    const { gateway } = gatewayWith({ requestToken });
    await gateway.renew(signal(), null);
    requestToken.mockImplementation(refusal);
    await expect(gateway.renew(signal(), null)).resolves.toBe("ended");
    await expect(gateway.loadToken()).resolves.toBeNull();
  });

  it("keeps one request in flight for everyone who asks", async () => {
    const held = new Held<string>();
    const requestToken = vi.fn(() => held.promise);
    const { gateway } = gatewayWith({ requestToken });
    const all = Promise.all([
      gateway.renew(signal(), null),
      gateway.renew(signal(), null),
      gateway.loadAccount(signal()),
    ]);
    held.resolve("secret-token");
    await expect(all).resolves.toEqual(["renewed", "renewed", ACCOUNT]);
    expect(requestToken).toHaveBeenCalledOnce();
  });

  it("lets one waiter give up without cancelling the others", async () => {
    const held = new Held<string>();
    const requestToken = vi.fn<TokenSessionCalls["requestToken"]>(() => held.promise);
    const { gateway } = gatewayWith({ requestToken });
    const leaver = new AbortController();
    const left = gateway.renew(leaver.signal, null);
    const stayed = gateway.renew(signal(), null);
    leaver.abort();
    await expect(left).rejects.toMatchObject({ name: "AbortError" });
    expect(requestToken.mock.calls[0]?.[0].aborted).toBe(false);
    held.resolve("secret-token");
    await expect(stayed).resolves.toBe("renewed");
  });

  it("abandons a request nobody waits for, even one that ignores its signal, and keeps nothing of it", async () => {
    const late = new Held<string>();
    const requestToken = vi.fn<(signal: AbortSignal) => Promise<string | null>>(() => late.promise);
    const { gateway } = gatewayWith({ requestToken });
    const leaver = new AbortController();
    const left = gateway.renew(leaver.signal, null);
    leaver.abort();
    await expect(left).rejects.toMatchObject({ name: "AbortError" });
    expect(requestToken.mock.calls[0]?.[0].aborted).toBe(true);
    late.resolve("late-token");
    await Promise.resolve();
    await expect(gateway.loadToken()).resolves.toBeNull();
    requestToken.mockImplementation(async () => "fresh-token");
    await gateway.renew(signal(), null);
    await expect(gateway.loadToken()).resolves.toBe("fresh-token");
  });

  it.each(["signOut", "forgetCredential"] as const)(
    "does not keep a token that arrives after %s",
    async (operation) => {
      const held = new Held<string>();
      const { gateway } = gatewayWith({ requestToken: () => held.promise });
      const renewal = gateway.renew(signal(), null);
      await gateway[operation]();
      held.resolve("secret-token");
      await expect(renewal).resolves.toBe("ended");
      await expect(gateway.loadToken()).resolves.toBeNull();
    },
  );

  it("forgets the token before the server is asked to sign out, and hands it to that call alone", async () => {
    const seen: (string | null)[] = [];
    const signOut = vi.fn(async (token: string | null) => {
      seen.push(token, await gateway.loadToken());
    });
    const { gateway } = gatewayWith({ signOut });
    await gateway.renew(signal(), null);
    await gateway.signOut();
    expect(seen).toEqual(["secret-token", null]);
  });

  it("hands the same token to a retry after the server did not confirm, and then drops it", async () => {
    const signOut = vi.fn<(token: string | null) => Promise<void>>(async () => undefined);
    signOut.mockRejectedValueOnce(ApiError.fromNetworkFailure(new TypeError("offline")));
    const { gateway } = gatewayWith({ signOut });
    await gateway.renew(signal(), null);
    await expect(gateway.signOut()).rejects.toMatchObject({ code: "network_error" });
    await expect(gateway.loadToken()).resolves.toBeNull();
    await gateway.signOut();
    await gateway.signOut();
    expect(signOut.mock.calls).toEqual([["secret-token"], ["secret-token"], [null]]);
  });

  it("forgets the token on forgetCredential without calling anything", async () => {
    const { gateway, calls } = gatewayWith();
    await gateway.renew(signal(), null);
    gateway.forgetCredential();
    await expect(gateway.loadToken()).resolves.toBeNull();
    expect(calls.signOut).not.toHaveBeenCalled();
  });

  it("never shows the token in JSON, enumeration or inspection", async () => {
    const { gateway } = gatewayWith();
    await gateway.renew(signal(), null);
    const shown = [
      JSON.stringify(gateway),
      JSON.stringify(Object.entries(gateway)),
      Object.getOwnPropertyNames(gateway).join(),
      inspect(gateway, { depth: 10, showHidden: true }),
    ].join();
    expect(shown).not.toContain("secret-token");
  });

  it("drops an error of the provider's own, which may quote a credential", async () => {
    const { gateway } = gatewayWith({ requestToken: () => Promise.reject(new Error("refresh r-123 refused")) });
    const failure = await gateway.renew(signal(), null).catch((error: unknown) => error);
    expect(failure).toMatchObject({ name: "ApiError", code: "network_error" });
    expect((failure as Error).cause).toBeUndefined();
    expect((failure as Error).message).not.toContain("r-123");
  });

  describe("a new token is nobody's until its account is read", () => {
    const BOB = { id: "u-2", name: "Bob", roles: [] };
    const offline = () => ApiError.fromNetworkFailure(new TypeError("offline"));

    /** A gateway holding `secret-1` for Ada, whose next tokens are numbered and whose account reads the test decides. */
    async function holding() {
      let issued = 0;
      const requestToken = vi.fn<TokenSessionCalls["requestToken"]>(async () => `secret-${++issued}`);
      const loadAccount = vi.fn<TokenSessionCalls["loadAccount"]>(async () => ACCOUNT);
      const { gateway, calls } = gatewayWith({ requestToken, loadAccount });
      await gateway.loadAccount(signal());
      return { gateway, calls, requestToken, loadAccount };
    }

    it("reads it with the new token, handed as an argument, while nobody else can have it", async () => {
      const { gateway, loadAccount } = await holding();
      const held = new Held<typeof ACCOUNT>();
      loadAccount.mockImplementation(() => held.promise);
      const renewal = gateway.renew(signal(), "u-1");
      await vi.waitFor(() => expect(loadAccount).toHaveBeenLastCalledWith("secret-2", expect.any(AbortSignal)));
      await expect(gateway.loadToken()).resolves.toBe("secret-1");
      held.resolve(ACCOUNT);
      await expect(renewal).resolves.toBe("renewed");
      await expect(gateway.loadToken()).resolves.toBe("secret-2");
    });

    it("keeps neither token when it is another person's, and loads that one without asking again", async () => {
      const { gateway, loadAccount, requestToken } = await holding();
      loadAccount.mockImplementation(async () => BOB);
      await expect(gateway.renew(signal(), "u-1")).resolves.toBe("replaced");
      await expect(gateway.loadToken()).resolves.toBeNull();
      await expect(gateway.loadAccount(signal())).resolves.toEqual(BOB);
      await expect(gateway.loadToken()).resolves.toBe("secret-2");
      expect(requestToken).toHaveBeenCalledTimes(2);
    });

    it("fails without serving it when the account cannot be read, and tries the same token again", async () => {
      const { gateway, loadAccount, requestToken } = await holding();
      loadAccount.mockRejectedValueOnce(offline());
      await expect(gateway.renew(signal(), "u-1")).rejects.toMatchObject({ code: "network_error" });
      await expect(gateway.loadToken()).resolves.toBe("secret-1");
      await expect(gateway.renew(signal(), "u-1")).resolves.toBe("renewed");
      await expect(gateway.loadToken()).resolves.toBe("secret-2");
      expect(requestToken).toHaveBeenCalledTimes(2);
    });

    it("asks for another when the one it kept to try again is refused", async () => {
      const { gateway, loadAccount, requestToken } = await holding();
      loadAccount.mockRejectedValueOnce(offline());
      await gateway.renew(signal(), "u-1").catch(() => undefined);
      loadAccount.mockRejectedValueOnce(ApiError.fromLoomBody(401, undefined));
      await expect(gateway.renew(signal(), "u-1")).resolves.toBe("renewed");
      await expect(gateway.loadToken()).resolves.toBe("secret-3");
      expect(requestToken).toHaveBeenCalledTimes(3);
    });

    it("says ended, keeping nothing, when the new token has nobody behind it", async () => {
      const { gateway, loadAccount } = await holding();
      loadAccount.mockImplementation(async () => null);
      await expect(gateway.renew(signal(), "u-1")).resolves.toBe("ended");
      await expect(gateway.loadToken()).resolves.toBeNull();
    });

    it.each(["signOut", "forgetCredential"] as const)("drops the unconfirmed token on %s", async (operation) => {
      const { gateway, loadAccount, requestToken, calls } = await holding();
      loadAccount.mockRejectedValueOnce(offline());
      await gateway.renew(signal(), "u-1").catch(() => undefined);
      await gateway[operation]();
      await gateway.renew(signal(), null);
      expect(requestToken).toHaveBeenCalledTimes(3);
      // Whose it was is unknown: signing out never hands it over, which could sign another person out.
      if (operation === "signOut") expect(calls.signOut).toHaveBeenCalledExactlyOnceWith("secret-1");
    });

    it("does not keep it when signing out while its account is read", async () => {
      const { gateway, loadAccount } = await holding();
      const held = new Held<typeof ACCOUNT>();
      loadAccount.mockImplementation(() => held.promise);
      const renewal = gateway.renew(signal(), "u-1");
      await vi.waitFor(() => expect(loadAccount).toHaveBeenCalledTimes(2));
      await gateway.signOut();
      held.resolve(ACCOUNT);
      await expect(renewal).resolves.toBe("ended");
      await expect(gateway.loadToken()).resolves.toBeNull();
    });

    it("never shows it in JSON, enumeration or inspection", async () => {
      const { gateway, loadAccount } = await holding();
      loadAccount.mockRejectedValueOnce(offline());
      const failure = await gateway.renew(signal(), "u-1").catch((error: unknown) => error);
      const shown = [JSON.stringify(gateway), inspect(gateway, { depth: 10, showHidden: true }), inspect(failure)];
      expect(shown.join()).not.toContain("secret-2");
    });
  });
});
