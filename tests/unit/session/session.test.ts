import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type SessionAccount } from "../../../src/core";
import { Session, type RenewalOutcome, type SessionOptions } from "../../../src/session";
import { MemorySessionGateway, MemorySessionTabs } from "../../../src/testing";
import { Held } from "../../support/held";

const ADA: SessionAccount = { id: "u-1", name: "Ada", roles: ["reader"] };
const BOB: SessionAccount = { id: "u-2", name: "Bob", roles: [] };

/** A memory gateway whose answers a test may hold back; a held call ignores its signal. */
class SlowGateway extends MemorySessionGateway {
  heldRenewal: Held<RenewalOutcome> | null = null;
  /** The account ids renewals were asked for. */
  expected: (string | null)[] = [];
  heldLoad: Held<SessionAccount | null> | null = null;
  heldSignOut: Held<void> | null = null;
  forgets = 0;

  override loadAccount(signal: AbortSignal): Promise<SessionAccount | null> {
    const own = super.loadAccount(signal);
    return this.heldLoad?.promise ?? own;
  }

  override renew(signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome> {
    this.expected.push(accountId);
    const own = super.renew(signal, accountId);
    return this.heldRenewal?.promise ?? own;
  }

  override signOut(): Promise<void> {
    const own = super.signOut();
    return this.heldSignOut?.promise ?? own;
  }

  forgetCredential(): void {
    this.forgets++;
  }
}

afterEach(() => vi.useRealTimers());

describe("Session", () => {
  function sessionOver(options: Partial<SessionOptions> = {}, account: SessionAccount | null = ADA) {
    const gateway = new SlowGateway({ account });
    const tabs = new MemorySessionTabs();
    const session = new Session({ gateway, tabs, ...options });
    return { gateway, tabs, session };
  }

  async function openSession(options: Partial<SessionOptions> = {}) {
    const all = sessionOver(options);
    await all.session.start();
    return all;
  }

  const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

  const rejectionOf = (work: Promise<unknown>) =>
    work.then(
      () => null,
      (error: unknown) => error,
    );

  it("is checking until it starts, with a signal in use", () => {
    const { session } = sessionOver();
    expect(session.getSnapshot()).toEqual({
      state: "checking",
      account: null,
      endReason: "none",
      signOutState: "none",
    });
    expect(session.signal.aborted).toBe(false);
  });

  it("opens with the account, copied, frozen and without what it should not carry, and announces it", async () => {
    const withExtra = { ...ADA, token: "secret-token" };
    const { session, tabs } = sessionOver({}, withExtra);
    const { getSnapshot, subscribe } = session;
    const heard = vi.fn();
    subscribe(heard);
    await session.start();
    const snapshot = getSnapshot();
    expect(snapshot).toEqual({ state: "open", account: ADA, endReason: "none", signOutState: "none" });
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.account)).toBe(true);
    expect(Object.isFrozen(snapshot.account?.roles)).toBe(true);
    expect(JSON.stringify(snapshot)).not.toContain("secret-token");
    expect(getSnapshot()).toBe(snapshot);
    expect(session.epoch).toBe(1);
    expect(tabs.announced).toEqual([{ kind: "started" }]);
    expect(heard).toHaveBeenCalledOnce();
  });

  it("ends with no reason when the page never had a session", async () => {
    const { session, tabs } = sessionOver({}, null);
    await session.start();
    expect(session.getSnapshot()).toMatchObject({ state: "ended", endReason: "none" });
    expect(session.signal.aborted).toBe(true);
    expect(tabs.announced).toEqual([]);
  });

  it("rejects a start it cannot check, leaving itself as it was, so it can be tried again", async () => {
    const { session, gateway } = sessionOver();
    gateway.setReachable(false);
    const failure = await rejectionOf(session.start());
    expect(failure).toMatchObject({ name: "ApiError", code: "network_error", isRetryable: true });
    expect(session.getSnapshot().state).toBe("checking");
    gateway.setReachable(true);
    await session.start();
    expect(session.getSnapshot().state).toBe("open");
  });

  it("goes on when a listener throws", async () => {
    const { session } = sessionOver();
    const other = vi.fn();
    session.subscribe(() => {
      throw new Error("a listener that fails");
    });
    session.subscribe(other);
    await session.start();
    await session.signOut();
    expect(session.getSnapshot()).toMatchObject({ state: "ended", signOutState: "confirmed" });
    expect(other).toHaveBeenCalled();
  });

  describe("renewing", () => {
    it("answers true at once for a credential already replaced", async () => {
      const { session, gateway } = await openSession();
      await expect(session.renew(0)).resolves.toBe(true);
      expect(gateway.renewals).toBe(0);
    });

    it("renews once for everyone who asks, and counts the new credential", async () => {
      const { session, gateway } = await openSession();
      const states: string[] = [];
      session.subscribe(() => states.push(session.getSnapshot().state));
      const epoch = session.epoch;
      const answers = await Promise.all(Array.from({ length: 10 }, () => session.renew(epoch)));
      expect(answers).toEqual(Array(10).fill(true));
      expect(gateway.renewals).toBe(1);
      expect(session.epoch).toBe(epoch + 1);
      expect(states).toEqual(["renewing", "open"]);
      expect(session.getSnapshot().account).toEqual(ADA);
    });

    it("starts no second renewal for a listener that asks while being told of the first", async () => {
      const { session, gateway } = await openSession();
      const asked: Promise<boolean>[] = [];
      session.subscribe(() => {
        if (session.getSnapshot().state === "renewing") asked.push(session.renew(session.epoch));
      });
      await expect(session.renew(session.epoch)).resolves.toBe(true);
      await expect(Promise.all(asked)).resolves.toEqual([true]);
      expect(gateway.renewals).toBe(1);
    });

    it("ends as expired everywhere when the gateway says the session is over", async () => {
      const { session, gateway, tabs } = await openSession();
      const { signal } = session;
      gateway.expire();
      await expect(session.renew(session.epoch)).resolves.toBe(false);
      expect(session.getSnapshot()).toEqual({
        state: "ended",
        account: null,
        endReason: "expired",
        signOutState: "none",
      });
      expect(signal.aborted).toBe(true);
      expect(signal.reason).toMatchObject({ code: "session_ended" });
      expect(tabs.announced.at(-1)).toEqual({ kind: "ended", reason: "expired" });
      expect(gateway.forgets).toBe(1);
      await expect(session.renew(session.epoch)).resolves.toBe(false);
      expect(gateway.renewals).toBe(1);
    });

    it.each([429, 500, 503])("stays open when the renewal fails with a %i, and passes it on", async (status) => {
      const { session, gateway } = await openSession();
      const failure = ApiError.fromLoomBody(status, undefined);
      gateway.heldRenewal = new Held();
      const epoch = session.epoch;
      const renewal = rejectionOf(session.renew(epoch));
      gateway.heldRenewal.reject(failure);
      expect(await renewal).toBe(failure);
      expect(session.getSnapshot().state).toBe("open");
      expect(session.epoch).toBe(epoch);
      expect(session.signal.aborted).toBe(false);
      gateway.heldRenewal = null;
      await expect(session.renew(epoch)).resolves.toBe(true);
    });

    it.each([
      ["30 s unless given", undefined, 30_000],
      ["the limit given", 1_000, 1_000],
    ])("gives up on a gateway that ignores its signal after %s", async (_title, timeLimitMs, expected) => {
      vi.useFakeTimers();
      const { session, gateway } = await openSession({ timeLimitMs });
      gateway.heldRenewal = new Held();
      const epoch = session.epoch;
      let outcome: unknown;
      void rejectionOf(session.renew(epoch)).then((error) => (outcome = error));
      await vi.advanceTimersByTimeAsync(expected - 1);
      expect(outcome).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(outcome).toMatchObject({ name: "ApiError", isRetryable: true });
      expect(session.getSnapshot().state).toBe("open");
      // The turn was given back: the next renewal reaches the gateway.
      gateway.heldRenewal = null;
      await expect(session.renew(epoch)).resolves.toBe(true);
      expect(gateway.renewals).toBe(2);
    });

    it("counts the wait for the turn in the limit, and asks nothing once it has passed", async () => {
      vi.useFakeTimers();
      const { session, gateway, tabs } = await openSession({ timeLimitMs: 1_000 });
      const otherTab = new Held<void>();
      void tabs.join().takeTurn(() => otherTab.promise);
      const failure = rejectionOf(session.renew(session.epoch));
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await failure).toMatchObject({ isRetryable: true });
      otherTab.resolve();
      await vi.advanceTimersByTimeAsync(0);
      expect(gateway.renewals).toBe(0);
    });
  });

  describe("renewing before any session was open", () => {
    it("goes back to checking when the gateway can renew", async () => {
      const { session } = sessionOver();
      await expect(session.renew(session.epoch)).resolves.toBe(true);
      expect(session.getSnapshot().state).toBe("checking");
    });

    it("ends with no reason, telling no other tab, when it cannot", async () => {
      const { session, tabs } = sessionOver({}, null);
      await expect(session.renew(session.epoch)).resolves.toBe(false);
      expect(session.getSnapshot()).toMatchObject({ state: "ended", endReason: "none" });
      expect(tabs.announced).toEqual([]);
    });
  });

  it.each(["signing out", "another tab saying it ended"])(
    "asks the gateway nothing for a read still waiting for its turn after %s",
    async (end) => {
      const { session, gateway, tabs } = await openSession();
      await session.signOut();
      const otherTab = new Held<void>();
      void tabs.join().takeTurn(() => otherTab.promise);
      const starting = session.start();
      await settled();
      if (end === "signing out") await session.signOut();
      else tabs.join().announce({ kind: "ended", reason: "expired" });
      await settled();
      otherTab.resolve();
      await starting;
      await settled();
      expect(gateway.loads).toBe(1);
    },
  );

  it("answers a start only once known, and announces it, when another tab's news overtakes it", async () => {
    const { session, gateway, tabs } = sessionOver();
    gateway.heldLoad = new Held();
    let isAnswered = false;
    const starting = session.start().then(() => (isAnswered = true));
    await settled();
    tabs.join().announce({ kind: "started" });
    await settled();
    expect(isAnswered).toBe(false);
    gateway.heldLoad.resolve(ADA);
    await starting;
    expect(session.getSnapshot().state).toBe("open");
    expect(tabs.announced).toEqual([{ kind: "started" }]);
  });

  it("drops a start overtaken by another tab saying the session ended", async () => {
    const { session, gateway, tabs } = sessionOver();
    gateway.heldLoad = new Held();
    const starting = session.start();
    await settled();
    tabs.join().announce({ kind: "ended", reason: "expired" });
    await settled();
    gateway.heldLoad.resolve(ADA);
    await starting;
    expect(session.getSnapshot()).toMatchObject({ state: "ended", account: null, endReason: "expired" });
  });

  it("does not tell of a start that another tab's end overtook, when it follows a later one", async () => {
    const { session, gateway, tabs } = await openSession();
    const other = tabs.join();
    gateway.heldLoad = new Held();
    const starting = session.start();
    await settled();
    other.announce({ kind: "ended", reason: "expired" });
    await settled();
    gateway.heldLoad.resolve(ADA);
    await starting;
    gateway.heldLoad = null;
    other.announce({ kind: "started" });
    await settled();
    expect(session.getSnapshot()).toMatchObject({ state: "open", account: ADA });
    expect(tabs.announced).toEqual([{ kind: "started" }]);
  });

  it("keeps quiet when what another tab told it to read cannot be read", async () => {
    const { session, gateway, tabs } = await openSession();
    // Another cookie, so that there is something to read: the requests of this tab are held back by it meanwhile.
    gateway.signIn(BOB);
    gateway.setReachable(false);
    tabs.join().announce({ kind: "started" });
    await settled();
    expect(session.getSnapshot()).toMatchObject({ state: "open", account: ADA });
  });

  describe("a renewal that finds another person", () => {
    it("asks for the account that is open, and for none before one is", async () => {
      const early = sessionOver();
      await early.session.renew(early.session.epoch);
      expect(early.gateway.expected).toEqual([null]);
      const { session, gateway } = await openSession();
      await session.renew(session.epoch);
      expect(gateway.expected).toEqual(["u-1"]);
    });

    it("ends the session in this tab alone and then opens the other one", async () => {
      const { session, gateway, tabs } = await openSession();
      const { signal, epoch } = session;
      const seen: unknown[] = [];
      session.subscribe(() => seen.push([session.getSnapshot().state, session.getSnapshot().account?.id]));
      gateway.signIn(BOB);
      await expect(session.renew(epoch)).resolves.toBe(false);
      await settled();
      expect(seen).toEqual([
        ["renewing", "u-1"],
        ["ended", undefined],
        ["open", "u-2"],
      ]);
      expect(signal.aborted).toBe(true);
      expect(signal.reason).toMatchObject({ code: "session_ended" });
      expect(session.signal.aborted).toBe(false);
      expect(session.epoch).toBeGreaterThan(epoch);
      // The start, and the news of the other person for the tabs that have not heard.
      expect(tabs.announced).toEqual([{ kind: "started" }, { kind: "started" }]);
      expect(gateway.forgets).toBe(0);
    });

    it("does not open it when a listener signs out on being told of the end", async () => {
      const { session, gateway } = await openSession();
      session.subscribe(() => {
        if (session.getSnapshot().endReason === "expired") void session.signOut();
      });
      gateway.signIn(BOB);
      await session.renew(session.epoch);
      await settled();
      expect(session.getSnapshot()).toMatchObject({ state: "ended", endReason: "signed_out" });
    });

    it("answers a refresh that led to it once the other account is open", async () => {
      const { session, gateway } = await openSession();
      gateway.heldLoad = new Held();
      const refreshing = session.refreshAccount();
      await settled();
      gateway.signIn(BOB);
      const held = gateway.heldLoad;
      gateway.heldLoad = null;
      held.resolve(null);
      await refreshing;
      expect(session.getSnapshot()).toMatchObject({ state: "open", account: BOB });
    });
  });

  describe("signing out", () => {
    it("ends here and tells the other tabs before the server answers", async () => {
      const { session, gateway, tabs } = await openSession();
      const { signal } = session;
      gateway.heldSignOut = new Held();
      const signingOut = session.signOut();
      expect(session.getSnapshot()).toEqual({
        state: "ended",
        account: null,
        endReason: "signed_out",
        signOutState: "pending",
      });
      expect(signal.aborted).toBe(true);
      expect(tabs.announced.at(-1)).toEqual({ kind: "ended", reason: "signed_out" });
      expect(session.signOut()).toBe(signingOut);
      expect(gateway.signOuts).toBe(1);
      gateway.heldSignOut.resolve();
      await signingOut;
      expect(session.getSnapshot().signOutState).toBe("confirmed");
      await session.signOut();
      expect(gateway.signOuts).toBe(1);
    });

    it("says it is unconfirmed without rejecting, and asks again when called again", async () => {
      const { session, gateway, tabs } = await openSession();
      gateway.setReachable(false);
      await expect(session.signOut()).resolves.toBeUndefined();
      expect(session.getSnapshot()).toMatchObject({ state: "ended", signOutState: "unconfirmed" });
      gateway.setReachable(true);
      await session.signOut();
      expect(session.getSnapshot().signOutState).toBe("confirmed");
      expect(gateway.signOuts).toBe(2);
      expect(tabs.announced.filter((change) => change.kind === "ended")).toHaveLength(1);
      expect(gateway.forgets).toBe(0);
    });

    it("gives up on a server that never answers", async () => {
      vi.useFakeTimers();
      const { session, gateway } = await openSession();
      gateway.heldSignOut = new Held();
      const signingOut = session.signOut();
      await vi.advanceTimersByTimeAsync(30_000);
      await signingOut;
      expect(session.getSnapshot().signOutState).toBe("unconfirmed");
    });

    it("wins over a renewal in flight, whose late answer is ignored", async () => {
      const { session, gateway } = await openSession();
      gateway.heldRenewal = new Held();
      const epoch = session.epoch;
      const renewal = session.renew(epoch);
      await session.signOut();
      await expect(renewal).resolves.toBe(false);
      gateway.heldRenewal.resolve("renewed");
      await settled();
      expect(session.getSnapshot()).toMatchObject({ state: "ended", endReason: "signed_out" });
      expect(session.epoch).toBe(epoch);
    });

    it("wins over a start in flight", async () => {
      const { session, gateway, tabs } = sessionOver();
      gateway.heldLoad = new Held();
      const starting = session.start();
      await session.signOut();
      gateway.heldLoad.resolve(ADA);
      await starting;
      expect(session.getSnapshot()).toMatchObject({ state: "ended", account: null });
      expect(tabs.announced).not.toContainEqual({ kind: "started" });
    });

    it("lets a later start wait for it, and open again", async () => {
      const { session, gateway } = await openSession();
      gateway.heldSignOut = new Held();
      const signingOut = session.signOut();
      const starting = session.start();
      await settled();
      expect(session.getSnapshot().state).toBe("ended");
      expect(gateway.loads).toBe(1);
      gateway.signIn(BOB);
      gateway.heldSignOut.resolve();
      await Promise.all([signingOut, starting]);
      expect(session.getSnapshot()).toEqual({ state: "open", account: BOB, endReason: "none", signOutState: "none" });
    });

    it("drops a start overtaken by a second sign-out", async () => {
      const { session, gateway } = await openSession();
      gateway.heldSignOut = new Held();
      const first = session.signOut();
      const starting = session.start();
      const second = session.signOut();
      gateway.heldSignOut.resolve();
      await Promise.all([first, starting, second]);
      expect(session.getSnapshot()).toMatchObject({ state: "ended", endReason: "signed_out" });
    });

    it("keeps its reason when a later start finds nobody", async () => {
      const { session } = await openSession();
      await session.signOut();
      await session.start();
      expect(session.getSnapshot()).toMatchObject({ state: "ended", endReason: "signed_out" });
    });
  });

  it("gives each session its own signal and a higher epoch", async () => {
    const { session, gateway } = await openSession();
    const { signal, epoch } = session;
    await session.signOut();
    gateway.signIn(ADA);
    await session.start();
    expect(signal.aborted).toBe(true);
    expect(session.signal).not.toBe(signal);
    expect(session.signal.aborted).toBe(false);
    expect(session.epoch).toBeGreaterThan(epoch);
  });

  describe("reading the account again", () => {
    it("takes new roles, and keeps the same snapshot when nothing changed", async () => {
      const { session, gateway } = await openSession();
      const before = session.getSnapshot();
      await session.refreshAccount();
      expect(session.getSnapshot()).toBe(before);
      gateway.signIn({ ...ADA, roles: ["admin"] });
      await session.refreshAccount();
      expect(session.getSnapshot().account?.roles).toEqual(["admin"]);
    });

    it("ends the old session before opening one for another person", async () => {
      const { session, gateway, tabs } = await openSession();
      const { signal, epoch } = session;
      const seen: unknown[] = [];
      session.subscribe(() => seen.push([session.getSnapshot().state, session.getSnapshot().account?.id]));
      gateway.signIn(BOB);
      await session.refreshAccount();
      expect(seen).toEqual([
        ["ended", undefined],
        ["open", "u-2"],
      ]);
      expect(signal.aborted).toBe(true);
      expect(session.signal.aborted).toBe(false);
      expect(session.epoch).toBe(epoch + 1);
      // The start, and the news of the other person.
      expect(tabs.announced).toEqual([{ kind: "started" }, { kind: "started" }]);
      expect(gateway.forgets).toBe(0);
    });

    it("renews once when told nobody is signed in, and ends if that is so", async () => {
      const { session, gateway, tabs } = await openSession();
      gateway.expire();
      await session.refreshAccount();
      expect(gateway.renewals).toBe(1);
      expect(session.getSnapshot()).toMatchObject({ state: "ended", endReason: "expired" });
      expect(tabs.announced.at(-1)).toEqual({ kind: "ended", reason: "expired" });
    });

    it("does nothing while no session is open", async () => {
      const { session, gateway } = sessionOver();
      await session.refreshAccount();
      expect(gateway.loads).toBe(0);
    });

    it("rejects what it cannot check, keeping the account", async () => {
      const { session, gateway } = await openSession();
      gateway.setReachable(false);
      await expect(session.refreshAccount()).rejects.toMatchObject({ isRetryable: true });
      expect(session.getSnapshot()).toMatchObject({ state: "open", account: ADA });
    });

    it("tells the other tabs nothing of a start that failed before it", async () => {
      const { session, gateway, tabs } = await openSession();
      gateway.setReachable(false);
      await expect(session.start()).rejects.toMatchObject({ isRetryable: true });
      gateway.setReachable(true);
      await session.refreshAccount();
      expect(tabs.announced).toEqual([{ kind: "started" }]);
    });

    it("goes on being renewed while a gateway that needs no turn reads the account", async () => {
      const { session, gateway } = await openSession();
      Object.assign(gateway, { loadsWithoutTurn: true });
      const held = new Held<RenewalOutcome>();
      gateway.heldRenewal = held;
      const renewing = session.renew(session.epoch);
      gateway.signIn({ ...ADA, roles: ["editor"] });
      await session.refreshAccount();
      expect(session.getSnapshot()).toMatchObject({ state: "renewing", account: { roles: ["editor"] } });
      held.resolve("renewed");
      await renewing;
      expect(session.getSnapshot()).toMatchObject({ state: "open", account: { roles: ["editor"] } });
    });
  });

  describe("a refusal right after renewing", () => {
    it("ends the session everywhere", async () => {
      const { session, gateway, tabs } = await openSession();
      session.reportRenewedRefusal(session.epoch);
      expect(session.getSnapshot()).toMatchObject({ state: "ended", endReason: "expired" });
      expect(tabs.announced.at(-1)).toEqual({ kind: "ended", reason: "expired" });
      expect(gateway.forgets).toBe(1);
    });

    it("is ignored for a credential already replaced", async () => {
      const { session } = await openSession();
      session.reportRenewedRefusal(session.epoch - 1);
      expect(session.getSnapshot().state).toBe("open");
    });
  });

  describe("three tabs", () => {
    async function threeTabs() {
      const first = new MemorySessionTabs();
      const server = new SlowGateway({ account: ADA });
      // One double serves all three, so it cannot hold a credential per tab: each reads what it is told of.
      Object.assign(server, { compareCredential: undefined });
      const all = [first, first.join(), first.join()].map((tabs) => ({
        tabs,
        session: new Session({ gateway: server, tabs }),
      }));
      const states = () => all.map(({ session }) => session.getSnapshot().state);
      const announced = () => all.map(({ tabs }) => tabs.announced.length);
      return { server, all, states, announced };
    }

    it("start the others when one signs in, and nobody answers back", async () => {
      const { all, states, announced } = await threeTabs();
      await all[0]!.session.start();
      await settled();
      expect(states()).toEqual(["open", "open", "open"]);
      expect(announced()).toEqual([1, 0, 0]);
    });

    it("read the account again where one is already open", async () => {
      const { server, all, announced } = await threeTabs();
      await all[0]!.session.start();
      await settled();
      server.signIn({ ...ADA, roles: ["admin"] });
      await all[1]!.session.start();
      await settled();
      expect(all.map(({ session }) => session.getSnapshot().account?.roles)).toEqual([["admin"], ["admin"], ["admin"]]);
      expect(announced()).toEqual([1, 1, 0]);
    });

    it.each(["signed_out", "expired"] as const)("end together when one ends as %s", async (reason) => {
      const { server, all, states, announced } = await threeTabs();
      await all[0]!.session.start();
      await settled();
      if (reason === "signed_out") await all[2]!.session.signOut();
      else {
        server.expire();
        await all[2]!.session.renew(all[2]!.session.epoch);
      }
      await settled();
      expect(states()).toEqual(["ended", "ended", "ended"]);
      expect(all.map(({ session }) => session.getSnapshot().endReason)).toEqual([reason, reason, reason]);
      expect(announced()).toEqual([1, 0, 1]);
      expect(server.signOuts).toBe(reason === "signed_out" ? 1 : 0);
      expect(server.renewals).toBe(reason === "expired" ? 1 : 0);
      expect(server.forgets).toBe(reason === "expired" ? 3 : 2);
    });
  });

  describe("telling the other tabs of another person", () => {
    /** Several tabs of one browser, all open with Ada, and what each has announced since. */
    async function tabsOpen(count: number) {
      const gateway = new ExpiringGateway({ account: ADA });
      // As in `three tabs`: one double cannot hold a credential per tab.
      Object.assign(gateway, { compareCredential: undefined });
      const first = new MemorySessionTabs();
      const tabs = [first, ...Array.from({ length: count - 1 }, () => first.join())];
      const sessions = tabs.map((tab) => new Session({ gateway, tabs: tab }));
      for (const session of sessions) await session.start();
      await settled();
      for (const tab of tabs) tab.announced.length = 0;
      const accounts = () => sessions.map((session) => session.getSnapshot().account?.id);
      const announced = () => tabs.map((tab) => tab.announced.map((change) => change.kind).join());
      return { gateway, tabs, sessions, accounts, announced };
    }

    class ExpiringGateway extends MemorySessionGateway {
      /** How many of the next reads find the credential expired. */
      expiredReads = 0;

      override async loadAccount(signal: AbortSignal): Promise<SessionAccount | null> {
        const account = await super.loadAccount(signal);
        return this.expiredReads-- > 0 ? null : account;
      }
    }

    it.each(["refreshAccount", "start"] as const)("says started once %s has opened them", async (operation) => {
      const { gateway, sessions, accounts, announced } = await tabsOpen(2);
      gateway.signIn(BOB);
      await sessions[0]![operation]();
      await settled();
      expect(accounts()).toEqual(["u-2", "u-2"]);
      expect(announced()).toEqual(["started", ""]);
    });

    it("says nothing when the same account is read again", async () => {
      const { sessions, announced } = await tabsOpen(2);
      await sessions[0]!.refreshAccount();
      await settled();
      expect(announced()).toEqual(["", ""]);
    });

    it("settles with three tabs, also when two find out at once", async () => {
      const { gateway, sessions, accounts, announced } = await tabsOpen(3);
      gateway.signIn(BOB);
      await Promise.all([sessions[0]!.refreshAccount(), sessions[1]!.refreshAccount()]);
      await settled();
      const afterwards = announced();
      const { loads } = gateway;
      await settled();
      expect(accounts()).toEqual(["u-2", "u-2", "u-2"]);
      // The second hears of it before its own read is done, so it has nothing of its own to tell.
      expect(afterwards).toEqual(["started", "", ""]);
      expect(announced()).toEqual(afterwards);
      expect(gateway.loads).toBe(loads);
    });

    it("says it after a renewal of its own found them", async () => {
      const { gateway, sessions, accounts, announced } = await tabsOpen(3);
      gateway.signIn(BOB);
      await sessions[0]!.renew(sessions[0]!.epoch);
      await settled();
      expect(accounts()).toEqual(["u-2", "u-2", "u-2"]);
      expect(announced()).toEqual(["started", "", ""]);
    });

    it("does not say it back when another tab's news led to the renewal that found them", async () => {
      const { gateway, tabs, accounts, announced } = await tabsOpen(2);
      gateway.signIn(BOB);
      gateway.expiredReads = 1;
      tabs[1]!.announce({ kind: "started" });
      await settled();
      await settled();
      expect(accounts()[0]).toBe("u-2");
      expect(announced()[0]).toBe("");
    });
  });

  describe("a credential that is another session's", () => {
    it("is opened as the account is, before anyone is told", async () => {
      const { session, gateway } = sessionOver();
      const opened: string[] = [];
      vi.spyOn(gateway, "openCredential").mockImplementation((id) => void opened.push(id));
      session.subscribe(() => opened.push(session.getSnapshot().state));
      await session.start();
      expect(opened).toEqual(["u-1", "open"]);
    });

    it("signs out this tab without telling the others, whose it is", async () => {
      const { session, gateway, tabs } = await openSession();
      gateway.signIn(BOB);
      await session.signOut();
      expect(session.getSnapshot()).toMatchObject({ state: "ended", signOutState: "unconfirmed" });
      expect(tabs.announced).toEqual([{ kind: "started" }]);
      expect(gateway.signedIn).toEqual(BOB);
    });
  });

  describe("following news of a session started elsewhere", () => {
    async function told(prepare: (gateway: SlowGateway) => void) {
      const open = await openSession();
      prepare(open.gateway);
      const { loads } = open.gateway;
      open.tabs.join().announce({ kind: "started" });
      await settled();
      return { ...open, reads: open.gateway.loads - loads };
    }

    it("reads nothing while the credential is still its own", async () => {
      const { reads } = await told(() => undefined);
      expect(reads).toBe(0);
    });

    it("reads once the credential is another's", async () => {
      const { reads, session } = await told((gateway) => gateway.signIn(BOB));
      expect(reads).toBe(1);
      expect(session.getSnapshot().account).toEqual(BOB);
    });

    it("ends here, telling nobody, when it cannot read and has nothing to compare", async () => {
      const { session, tabs } = await told((gateway) => {
        vi.spyOn(gateway, "compareCredential").mockReturnValue("unknown");
        gateway.setReachable(false);
      });
      expect(session.getSnapshot()).toMatchObject({ state: "ended", account: null, endReason: "expired" });
      expect(session.signal.aborted).toBe(true);
      expect(tabs.announced).toEqual([{ kind: "started" }]);
    });

    it("stays open when it cannot read and the credential is its own to keep", async () => {
      const { session } = await told((gateway) => {
        Object.assign(gateway, { compareCredential: undefined });
        gateway.setReachable(false);
      });
      expect(session.getSnapshot()).toMatchObject({ state: "open", account: ADA });
    });

    it.each(["pending", "unconfirmed", "confirmed"] as const)(
      "does not reopen a tab whose own sign-out is %s",
      async (signOutState) => {
        const { session, gateway, tabs } = await openSession();
        const held = new Held<void>();
        if (signOutState === "pending") vi.spyOn(gateway, "signOut").mockReturnValue(held.promise);
        if (signOutState === "unconfirmed") gateway.setReachable(false);
        void session.signOut();
        await settled();
        gateway.setReachable(true);
        gateway.signIn(BOB);
        const { loads } = gateway;
        tabs.join().announce({ kind: "started" });
        await settled();
        held.resolve();
        await settled();
        expect(session.getSnapshot()).toMatchObject({ state: "ended", endReason: "signed_out" });
        expect(gateway.loads).toBe(loads);
        await session.start();
        expect(session.getSnapshot()).toMatchObject({ state: "open", account: BOB });
      },
    );
  });

  describe("whether its credential is still its own", () => {
    it("says so from the gateway's comparison, without asking the server", async () => {
      const { session, gateway } = await openSession();
      const { loads } = gateway;
      const compare = vi.spyOn(gateway, "compareCredential");
      for (const [comparison, isCurrent] of [
        ["same", true],
        ["unknown", true],
        ["missing", false],
        ["other", false],
      ] as const) {
        compare.mockReturnValue(comparison);
        expect(session.isCredentialCurrent()).toBe(isCurrent);
      }
      Object.assign(gateway, { compareCredential: undefined });
      expect(session.isCredentialCurrent()).toBe(true);
      expect(gateway.loads).toBe(loads);
    });

    it.each([
      [true, "open"],
      [undefined, "checking"],
    ] as const)("reads the account without waiting for other tabs: %s", async (loadsWithoutTurn, state) => {
      const { session, gateway, tabs } = sessionOver();
      Object.assign(gateway, { loadsWithoutTurn });
      const held = new Held<void>();
      void tabs.join().takeTurn(() => held.promise);
      const starting = session.start();
      await settled();
      expect(session.getSnapshot().state).toBe(state);
      held.resolve();
      await starting;
    });
  });

  describe("a sign-out the other tabs were not told of at once", () => {
    const ended = { kind: "ended", reason: "signed_out" };

    /** A session whose cookie is no longer the one it opened, so ending it says nothing about the other tabs yet. */
    async function superseded() {
      const open = await openSession();
      vi.spyOn(open.gateway, "compareCredential").mockReturnValue("other");
      return open;
    }

    it("is told once the server confirms it", async () => {
      const { session, gateway, tabs } = await superseded();
      const held = new Held<void>();
      vi.spyOn(gateway, "signOut").mockReturnValue(held.promise);
      const signingOut = session.signOut();
      await settled();
      expect(tabs.announced).not.toContainEqual(ended);
      held.resolve();
      await signingOut;
      expect(tabs.announced).toEqual([{ kind: "started" }, ended]);
    });

    it("is told once, when a retry is the one confirmed", async () => {
      const { session, gateway, tabs } = await superseded();
      gateway.setReachable(false);
      await session.signOut();
      expect(tabs.announced).not.toContainEqual(ended);
      gateway.setReachable(true);
      await session.signOut();
      await session.signOut();
      expect(tabs.announced).toEqual([{ kind: "started" }, ended]);
    });

    it("is not told of a session once another one has opened here", async () => {
      const { session, gateway, tabs } = await superseded();
      gateway.setReachable(false);
      await session.signOut();
      gateway.setReachable(true);
      await session.start();
      vi.mocked(gateway.compareCredential).mockReturnValue("same");
      await session.signOut();
      expect(tabs.announced.filter((change) => change.kind === "ended")).toHaveLength(1);
    });

    it("is forgotten once another session opens here, even if another tab then ends that one", async () => {
      const { session, gateway, tabs } = await superseded();
      gateway.setReachable(false);
      await session.signOut();
      gateway.setReachable(true);
      await session.start();
      tabs.join().announce({ kind: "ended", reason: "signed_out" });
      await settled();
      await session.signOut();
      expect(tabs.announced).not.toContainEqual(ended);
    });
  });

  describe("signed out by its own gateway, while being asked something", () => {
    /** Signs out the first time only: signing out compares the credential too. */
    function signOutOnce(session: Session): () => void {
      let isDone = false;
      return () => {
        if (isDone) return;
        isDone = true;
        void session.signOut();
      };
    }

    it("stays ended when it happens as a renewal is asked for", async () => {
      const { session, gateway } = await openSession({ tabs: undefined });
      const signOut = signOutOnce(session);
      vi.spyOn(gateway, "renew").mockImplementation(async () => {
        signOut();
        return "renewed";
      });

      const renewal = session.renew(session.epoch);

      expect(session.getSnapshot()).toMatchObject({ state: "ended", account: null, endReason: "signed_out" });
      expect(await renewal).toBe(false);
      await settled();
      expect(session.getSnapshot()).toMatchObject({ state: "ended", signOutState: "confirmed" });
    });

    it("opens nobody else's when it happens as another tab's news is followed", async () => {
      const { session, gateway, tabs } = await openSession();
      const signOut = signOutOnce(session);
      gateway.signIn(BOB);
      vi.spyOn(gateway, "compareCredential").mockImplementation(() => {
        signOut();
        return "other";
      });

      tabs.join().announce({ kind: "started" });
      await settled();

      expect(session.getSnapshot()).toMatchObject({ state: "ended", account: null, endReason: "signed_out" });
    });
  });
});
