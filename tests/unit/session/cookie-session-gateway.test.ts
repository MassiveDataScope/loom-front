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

  describe("as the CSRF source of the product's clients", () => {
    const ADA = { id: "u-1", name: "Ada", roles: [] };
    const BOB = { id: "u-2", name: "Bob", roles: [] };
    const offline = () => ApiError.fromNetworkFailure(new TypeError("offline"));

    /** A browser whose CSRF cookie and signed-in person the test moves by hand. */
    function browser() {
      const state = { cookie: "csrf-ada" as string | null, person: ADA as typeof ADA | null };
      const calls = {
        loadAccount: vi.fn<CookieSessionCalls["loadAccount"]>(async () => state.person),
        signOut: vi.fn<CookieSessionCalls["signOut"]>(async () => undefined),
      };
      const gateway = new CookieSessionGateway(calls, { loadCsrfToken: () => state.cookie });
      const signInAsBob = () => Object.assign(state, { cookie: "csrf-bob", person: BOB });
      return { state, calls, gateway, signInAsBob };
    }

    async function opened() {
      const all = browser();
      await all.gateway.loadAccount(signal());
      all.gateway.openCredential(ADA.id);
      return all;
    }

    it("serves nothing until the session opens what was read, and then that, never the live cookie", async () => {
      const { gateway, signInAsBob } = browser();
      await gateway.loadAccount(signal());
      expect(gateway.loadCsrfToken()).toBeNull();
      gateway.openCredential(ADA.id);
      signInAsBob();
      expect(gateway.loadCsrfToken()).toBe("csrf-ada");
    });

    it("keeps the value of the open account while another one has only been read", async () => {
      const { gateway, signInAsBob } = await opened();
      signInAsBob();
      await gateway.loadAccount(signal());
      expect(gateway.loadCsrfToken()).toBe("csrf-ada");
      gateway.openCredential(ADA.id);
      expect(gateway.loadCsrfToken()).toBe("csrf-ada");
      gateway.openCredential(BOB.id);
      expect(gateway.loadCsrfToken()).toBe("csrf-bob");
    });

    it("ignores a read whose signal aborted meanwhile", async () => {
      const { gateway, state, calls } = await opened();
      const reader = new AbortController();
      calls.loadAccount.mockImplementation(async () => {
        reader.abort();
        return ADA;
      });
      state.cookie = "csrf-late";
      await gateway.loadAccount(reader.signal);
      gateway.openCredential(ADA.id);
      expect(gateway.loadCsrfToken()).toBe("csrf-ada");
    });

    it("reads again when the value changed during the read, rather than pinning it to the wrong person", async () => {
      const { gateway, calls, signInAsBob } = browser();
      calls.loadAccount.mockImplementationOnce(async () => {
        signInAsBob();
        return ADA;
      });
      await expect(gateway.loadAccount(signal())).resolves.toEqual(BOB);
      expect(calls.loadAccount).toHaveBeenCalledTimes(2);
      gateway.openCredential(BOB.id);
      expect(gateway.loadCsrfToken()).toBe("csrf-bob");
    });

    it("gives up, as for a server it cannot reach, on a value that keeps changing", async () => {
      const { gateway, state, calls } = browser();
      let changes = 0;
      calls.loadAccount.mockImplementation(async () => {
        state.cookie = `csrf-${++changes}`;
        return ADA;
      });
      await expect(gateway.loadAccount(signal())).rejects.toMatchObject({ code: "network_error" });
      expect(calls.loadAccount).toHaveBeenCalledTimes(3);
      gateway.openCredential(ADA.id);
      expect(gateway.loadCsrfToken()).toBeNull();
    });

    it("accepts a value the read restored, after reading once more", async () => {
      const { gateway, state, calls } = browser();
      state.cookie = null;
      calls.loadAccount.mockImplementation(async () => {
        state.cookie = "csrf-restored";
        return ADA;
      });
      await gateway.loadAccount(signal());
      gateway.openCredential(ADA.id);
      expect(gateway.loadCsrfToken()).toBe("csrf-restored");
      expect(calls.loadAccount).toHaveBeenCalledTimes(2);
    });

    it("never pins to one person the value of another who signed in where there was none", async () => {
      const { gateway, state, calls, signInAsBob } = browser();
      state.cookie = null;
      calls.loadAccount.mockImplementationOnce(async () => {
        signInAsBob();
        return ADA;
      });
      await expect(gateway.loadAccount(signal())).resolves.toEqual(BOB);
      gateway.openCredential(ADA.id);
      expect(gateway.loadCsrfToken()).toBeNull();
    });

    it("takes the new value of the same person on renewing", async () => {
      const { gateway, state } = await opened();
      state.cookie = "csrf-ada-2";
      await expect(gateway.renew(signal(), ADA.id)).resolves.toBe("renewed");
      expect(gateway.loadCsrfToken()).toBe("csrf-ada-2");
    });

    it.each([
      ["another person has signed in", BOB, "replaced"],
      ["nobody is signed in", null, "ended"],
    ] as const)("drops the value when renewing finds %s", async (_case, person, outcome) => {
      const { gateway, state } = await opened();
      Object.assign(state, { person, cookie: person && "csrf-bob" });
      await expect(gateway.renew(signal(), ADA.id)).resolves.toBe(outcome);
      expect(gateway.loadCsrfToken()).toBeNull();
    });

    it("drops the value, and what was read, on forgetCredential", async () => {
      const { gateway } = await opened();
      gateway.forgetCredential();
      gateway.openCredential(ADA.id);
      expect(gateway.loadCsrfToken()).toBeNull();
    });

    it("signs out with the value of the session, also on a retry after the cookie was replaced", async () => {
      const { gateway, calls, signInAsBob } = await opened();
      calls.signOut.mockRejectedValueOnce(offline());
      await expect(gateway.signOut()).rejects.toMatchObject({ code: "network_error" });
      expect(gateway.loadCsrfToken()).toBeNull();
      signInAsBob();
      await gateway.signOut();
      expect(calls.signOut.mock.calls).toEqual([["csrf-ada"], ["csrf-ada"]]);
    });

    it("never signs out with the live value once it has held a session", async () => {
      const { gateway, calls, signInAsBob } = await opened();
      signInAsBob();
      await gateway.renew(signal(), ADA.id);
      await gateway.signOut();
      expect(calls.signOut).toHaveBeenCalledExactlyOnceWith(null);
    });

    it("signs out with the cookie's value when it never held a session", async () => {
      const { gateway, calls } = browser();
      await gateway.signOut();
      expect(calls.signOut).toHaveBeenCalledExactlyOnceWith("csrf-ada");
    });

    it("compares the live cookie with the value of the session it opened", async () => {
      const { gateway, state, signInAsBob } = browser();
      expect(gateway.compareCredential()).toBe("unknown");
      await gateway.loadAccount(signal());
      gateway.openCredential(ADA.id);
      expect(gateway.compareCredential()).toBe("same");
      state.cookie = null;
      expect(gateway.compareCredential()).toBe("missing");
      signInAsBob();
      expect(gateway.compareCredential()).toBe("other");
      gateway.forgetCredential();
      expect(gateway.compareCredential()).toBe("other");
    });

    it("has no value and nothing to compare without a source", async () => {
      const signOut = vi.fn<CookieSessionCalls["signOut"]>(async () => undefined);
      const gateway = new CookieSessionGateway({ loadAccount: async () => ADA, signOut });
      await gateway.loadAccount(signal());
      gateway.openCredential(ADA.id);
      expect(gateway.loadCsrfToken()).toBeNull();
      expect(gateway.compareCredential()).toBe("unknown");
      await gateway.signOut();
      expect(signOut).toHaveBeenCalledExactlyOnceWith(null);
    });

    it("fails without quoting a source that throws", async () => {
      const source = {
        loadCsrfToken: (): string => {
          throw new Error("cookie csrf=abc");
        },
      };
      const gateway = new CookieSessionGateway({ loadAccount: async () => ADA, signOut: async () => {} }, source);
      const failure = await gateway.loadAccount(signal()).catch((error: unknown) => error);
      expect(failure).toMatchObject({ code: "network_error" });
      expect((failure as Error).message).not.toContain("abc");
      await expect(gateway.signOut()).rejects.toMatchObject({ code: "network_error" });
      expect(gateway.compareCredential()).toBe("unknown");
    });
  });

  describe("signing out after the cookie changed", () => {
    const ADA = { id: "u-1", name: "Ada", roles: [] };
    const BOB = { id: "u-2", name: "Bob", roles: [] };
    const offline = () => ApiError.fromNetworkFailure(new TypeError("offline"));

    /** A gateway with Ada's session opened, over a server that refuses a sign-out naming another session. */
    async function opened() {
      const state = { cookie: "csrf-ada" as string | null, session: "csrf-ada", person: ADA as typeof ADA | null };
      const calls = {
        loadAccount: vi.fn<CookieSessionCalls["loadAccount"]>(async () => {
          state.cookie = state.session;
          return state.person;
        }),
        signOut: vi.fn<CookieSessionCalls["signOut"]>(async (csrfToken) => {
          const isOfTheCookie = csrfToken === state.cookie && csrfToken === state.session;
          if (!isOfTheCookie) throw ApiError.fromLoomBody(403, undefined);
        }),
      };
      const gateway = new CookieSessionGateway(calls, { loadCsrfToken: () => state.cookie });
      await gateway.loadAccount(signal());
      gateway.openCredential(ADA.id);
      calls.loadAccount.mockClear();
      const signInAgain = (person = ADA) => Object.assign(state, { cookie: "csrf-2", session: "csrf-2", person });
      return { state, calls, gateway, signInAgain };
    }

    it("reads nothing while the cookie is the session's", async () => {
      const { gateway, calls } = await opened();
      await gateway.signOut();
      expect(calls.loadAccount).not.toHaveBeenCalled();
    });

    it("ends the new session of the same person, with its value", async () => {
      const { gateway, calls, signInAgain } = await opened();
      signInAgain();
      await gateway.signOut();
      expect(calls.signOut).toHaveBeenCalledExactlyOnceWith("csrf-2");
    });

    it("has a lost value restored by reading, and signs out with it", async () => {
      const { gateway, state, calls } = await opened();
      state.cookie = null;
      await gateway.signOut();
      expect(calls.signOut).toHaveBeenCalledExactlyOnceWith("csrf-ada");
    });

    it.each(["csrf-ada", null])(
      "retries with the value of the first attempt (%s) where no session was ever opened",
      async (first) => {
        const state = { cookie: first as string | null };
        const signOut = vi.fn<CookieSessionCalls["signOut"]>().mockRejectedValueOnce(offline());
        const calls = { loadAccount: async () => BOB, signOut };
        const gateway = new CookieSessionGateway(calls, { loadCsrfToken: () => state.cookie });
        await gateway.signOut().catch(() => undefined);
        state.cookie = "csrf-bob";
        await gateway.signOut();
        expect(signOut.mock.calls).toEqual([[first], [first]]);
      },
    );

    it("sends its own value, never theirs, when the cookie is another person's", async () => {
      const { gateway, calls, signInAgain } = await opened();
      signInAgain(BOB);
      await expect(gateway.signOut()).rejects.toMatchObject({ status: 403 });
      expect(calls.signOut).toHaveBeenCalledExactlyOnceWith("csrf-ada");
    });

    it("stays unconfirmed when the account cannot be read, and reads again on the retry", async () => {
      const { gateway, calls, signInAgain } = await opened();
      signInAgain();
      calls.loadAccount.mockRejectedValueOnce(offline());
      await expect(gateway.signOut()).rejects.toMatchObject({ code: "network_error" });
      expect(calls.signOut).not.toHaveBeenCalled();
      await gateway.signOut();
      expect(calls.signOut).toHaveBeenCalledExactlyOnceWith("csrf-2");
    });

    it("does not end the session of whoever signed in while its own read was slow", async () => {
      const { gateway, state, calls, signInAgain } = await opened();
      signInAgain();
      let answer = () => undefined as void;
      calls.loadAccount.mockImplementationOnce(() => new Promise((resolve) => (answer = () => resolve(ADA))));
      const signingOut = gateway.signOut();
      Object.assign(state, { cookie: "csrf-bob", session: "csrf-bob", person: BOB });
      await gateway.loadAccount(signal());
      gateway.openCredential(BOB.id);
      answer();
      await expect(signingOut).rejects.toMatchObject({ status: 403 });
      expect(calls.signOut).toHaveBeenCalledExactlyOnceWith("csrf-ada");
    });

    it("forgets whose session it was trying to end once another one opens", async () => {
      const { gateway, calls, signInAgain } = await opened();
      calls.signOut.mockRejectedValueOnce(offline());
      await gateway.signOut().catch(() => undefined);
      signInAgain(BOB);
      await gateway.loadAccount(signal());
      gateway.openCredential(BOB.id);
      await gateway.signOut();
      expect(calls.signOut).toHaveBeenLastCalledWith("csrf-2");
    });
  });
});
