import { describe, expect, it } from "vitest";
import type { SessionAccount } from "../../core/index.js";
import type { SessionGateway } from "../../session/index.js";

/** The situation a case puts a gateway's server in. */
export interface SessionGatewayScenario {
  /** Who is signed in when the gateway is built; `null` when nobody is. */
  readonly account: SessionAccount | null;
}

/** A gateway under test, and the way to play its server. */
export interface SessionGatewayHarness {
  readonly gateway: SessionGateway;
  /** A person signs in where the gateway looks, starting a new session, without anyone signing out first. */
  signInAs(account: SessionAccount): void;
  /** Who the server holds to be signed in there now. */
  signedIn(): SessionAccount | null;
  /** The server ends the session: it expired, or an administrator closed it. */
  endSession(): void;
  /** Whether the server can be reached. */
  setReachable(isReachable: boolean): void;
}

/** Builds a new gateway and server in a scenario: new ones for each case. */
export type SessionGatewayFactory = (scenario: SessionGatewayScenario) => SessionGatewayHarness;

/** What every `SessionGateway` promises (its TSDoc), for the double and for any adapter alike. */
export function describeSessionGatewayContract(name: string, makeHarness: SessionGatewayFactory): void {
  describe(`${name} honours the SessionGateway contract`, () => {
    const account: SessionAccount = { id: "u-1", name: "Ada", roles: ["admin", "reader"] };
    const other: SessionAccount = { id: "u-2", name: "Bob", roles: [] };
    const open = () => makeHarness({ account });
    const signal = () => new AbortController().signal;

    it("loads who is signed in", async () => {
      await expect(open().gateway.loadAccount(signal())).resolves.toEqual(account);
    });

    it("loads null when nobody is", async () => {
      await expect(makeHarness({ account: null }).gateway.loadAccount(signal())).resolves.toBeNull();
    });

    it("renews while the session goes on", async () => {
      const { gateway } = open();
      await gateway.loadAccount(signal());
      await expect(gateway.renew(signal(), account.id)).resolves.toBe("renewed");
      await expect(gateway.renew(signal(), account.id)).resolves.toBe("renewed");
    });

    it("takes any account as renewed while nobody was open yet", async () => {
      await expect(open().gateway.renew(signal(), null)).resolves.toBe("renewed");
    });

    it("answers replaced once another account has signed in, and then loads that one", async () => {
      const harness = open();
      await harness.gateway.loadAccount(signal());
      harness.signInAs(other);
      await expect(harness.gateway.renew(signal(), account.id)).resolves.toBe("replaced");
      await expect(harness.gateway.loadAccount(signal())).resolves.toEqual(other);
    });

    it("answers ended to a renewal once the server ended the session", async () => {
      const harness = open();
      await harness.gateway.loadAccount(signal());
      harness.endSession();
      await expect(harness.gateway.renew(signal(), account.id)).resolves.toBe("ended");
    });

    it("loads null once the server ended the session", async () => {
      const harness = open();
      harness.endSession();
      await expect(harness.gateway.loadAccount(signal())).resolves.toBeNull();
    });

    it("rejects a renewal it cannot check, rather than answering ended", async () => {
      const harness = open();
      await harness.gateway.loadAccount(signal());
      harness.setReachable(false);
      await expect(harness.gateway.renew(signal(), account.id)).rejects.toBeDefined();
    });

    it("rejects a load it cannot check, rather than answering null", async () => {
      const harness = open();
      harness.setReachable(false);
      await expect(harness.gateway.loadAccount(signal())).rejects.toBeDefined();
    });

    it("has nobody signed in after signing out", async () => {
      const { gateway } = open();
      await gateway.loadAccount(signal());
      await gateway.signOut();
      await expect(gateway.loadAccount(signal())).resolves.toBeNull();
      await expect(gateway.renew(signal(), account.id)).resolves.toBe("ended");
    });

    it("rejects a sign-out the server cannot confirm, and lets it be tried again", async () => {
      const harness = open();
      await harness.gateway.loadAccount(signal());
      harness.setReachable(false);
      await expect(harness.gateway.signOut()).rejects.toBeDefined();
      harness.setReachable(true);
      await harness.gateway.signOut();
      await expect(harness.gateway.loadAccount(signal())).resolves.toBeNull();
    });

    it("signs out nobody else when another account has signed in since", async () => {
      const harness = open();
      await harness.gateway.loadAccount(signal());
      harness.gateway.openCredential?.(account.id);
      harness.signInAs(other);
      await harness.gateway.signOut().catch(() => undefined);
      expect(harness.signedIn()).toEqual(other);
    });

    it("signs out the same person, who has signed in again since", async () => {
      const harness = open();
      await harness.gateway.loadAccount(signal());
      harness.gateway.openCredential?.(account.id);
      harness.signInAs(account);
      await harness.gateway.signOut();
      expect(harness.signedIn()).toBeNull();
    });

    it("notices a credential that another account has replaced, if the browser holds it", async () => {
      const harness = open();
      const compare = (ifOwn: string) => harness.gateway.compareCredential?.() ?? ifOwn;
      await harness.gateway.loadAccount(signal());
      harness.gateway.openCredential?.(account.id);
      expect(["same", "unknown"]).toContain(compare("same"));
      harness.signInAs(other);
      expect(compare("other")).toBe("other");
    });

    it("rejects a load and a renewal whose signal has already aborted", async () => {
      const { gateway } = open();
      await expect(gateway.loadAccount(AbortSignal.abort())).rejects.toBeDefined();
      await expect(gateway.renew(AbortSignal.abort(), account.id)).rejects.toBeDefined();
    });
  });
}
