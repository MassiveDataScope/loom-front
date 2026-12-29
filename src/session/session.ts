import { ApiError, type SessionAccount, type SessionGuard } from "../core/index.js";
import { BoundedGateway } from "./bounded-gateway.js";
import { GatewayCall } from "./gateway-call.js";
import { LatestIntention } from "./latest-intention.js";
import type { RenewalOutcome, SessionGateway } from "./session-gateway.js";
import { NOT_OVER, SnapshotStore, type EndReason, type SessionEnd, type SessionSnapshot } from "./session-snapshot.js";
import { SoloTab, type AnnouncedEndReason, type SessionChange, type SessionTabs } from "./session-tabs.js";

export interface SessionOptions {
  readonly gateway: SessionGateway;
  /** The other tabs of the product; without them this one goes on alone. */
  readonly tabs?: SessionTabs;
  /** The longest to wait for the server, the wait for other tabs included: 30 s unless given. */
  readonly timeLimitMs?: number;
}

export const DEFAULT_SESSION_TIME_LIMIT_MS = 30_000;

/**
 * Looks after a session once signed in: renews it once for everyone, ends it, and keeps the tabs in step. Hand it
 * to `LoomClient` as its `session`. `subscribe` and `getSnapshot` are bound, for `useSyncExternalStore`.
 *
 * - Ending aborts `signal`, so what belongs to the session is cancelled and its late answers are dropped. The next
 *   session has another signal and a higher `epoch`.
 * - Of overlapping `start`, `refreshAccount` and `signOut`, the last one asked decides; a late answer is dropped.
 * - It never persists anything, and only tells the other tabs that a session started or ended.
 */
export class Session implements SessionGuard {
  private readonly server: BoundedGateway;
  private readonly tabs: SessionTabs;
  private readonly store = new SnapshotStore();
  private controller = new AbortController();
  private currentEpoch = 0;
  /** Every start, reading, sign-out and end overtakes what was under way. */
  private readonly latest = new LatestIntention();
  /** Whether this page ever had a session open: only then can one have expired. */
  private hasBeenOpen = false;
  /** Whether a `start` is still to tell the other tabs that the session began. */
  private isStartUnannounced = false;
  private renewal: Promise<boolean> | null = null;
  private signingOut: Promise<void> | null = null;
  /** A sign-out the other tabs are still to be told of: the cookie was not this session's when it was asked. */
  private isEndUnannounced = false;

  constructor({ gateway, tabs = new SoloTab(), timeLimitMs = DEFAULT_SESSION_TIME_LIMIT_MS }: SessionOptions) {
    this.server = new BoundedGateway(gateway, tabs, timeLimitMs);
    this.tabs = tabs;
    this.subscribe = this.subscribe.bind(this);
    this.getSnapshot = this.getSnapshot.bind(this);
    tabs.onChange((change) => this.follow(change));
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  get epoch(): number {
    return this.currentEpoch;
  }

  /**
   * @param listener - Called after every change of the snapshot.
   * @returns The function that stops the calls.
   */
  subscribe(listener: () => void): () => void {
    return this.store.subscribe(listener);
  }

  /** The session as it is now; the same object while nothing changes. */
  getSnapshot(): SessionSnapshot {
    return this.store.snapshot;
  }

  /**
   * Reads who is signed in: call it when the page loads and after signing in. A sign-out still being asked of the
   * server is waited for first.
   *
   * @throws ApiError when it could not be known; the session stays as it was, so it can be tried again.
   */
  start(): Promise<void> {
    this.isStartUnannounced = true;
    return this.load();
  }

  /**
   * Reads the account again, for its name and roles. Does nothing unless a session is open. Another account id is
   * another person: the session ends and a new one opens.
   *
   * @throws ApiError when it could not be known.
   */
  async refreshAccount(): Promise<void> {
    if (this.store.snapshot.account) await this.load();
  }

  isCredentialCurrent(): boolean {
    const comparison = this.server.gateway.compareCredential?.();
    return comparison !== "missing" && comparison !== "other";
  }

  renew(refusedEpoch: number): Promise<boolean> {
    return this.renewUnder(refusedEpoch, false);
  }

  /** @param isHearsay - Whether another tab's news led here, for what is told back. */
  private renewUnder(refusedEpoch: number, isHearsay: boolean): Promise<boolean> {
    if (this.store.snapshot.state === "ended") return Promise.resolve(false);
    if (refusedEpoch < this.currentEpoch) return Promise.resolve(true);
    if (this.renewal) return this.renewal;
    const session = this.controller;
    const renewal = this.askToRenew(session, isHearsay);
    // The gateway may have signed out on being asked: what has ended must not show as being renewed.
    if (session.signal.aborted) return renewal;
    this.renewal = renewal;
    this.store.publish({ state: "renewing", account: this.store.snapshot.account, ...NOT_OVER });
    return renewal;
  }

  reportRenewedRefusal(refusedEpoch: number): void {
    if (this.store.snapshot.state !== "ended" && refusedEpoch === this.currentEpoch) this.expire();
  }

  /**
   * Ends the session here and in the other tabs at once, then asks the server. It never rejects: `signOutState` in
   * the snapshot becomes `confirmed` or `unconfirmed`, and calling again while unconfirmed asks the server again.
   */
  signOut(): Promise<void> {
    this.latest.supersede();
    if (this.signingOut) return this.signingOut;
    const { state, endReason, signOutState } = this.store.snapshot;
    if (state === "ended" && signOutState === "confirmed") return Promise.resolve();
    const isNews = state !== "ended" || endReason !== "signed_out";
    // Another session's cookie: ending this one says nothing about theirs until the server says whose it was.
    if (isNews) this.isEndUnannounced = this.server.gateway.compareCredential?.() === "other";
    this.close({ endReason: "signed_out", signOutState: "pending" });
    if (isNews && !this.isEndUnannounced) this.announceEnd("signed_out");
    this.signingOut = this.confirmSignOut();
    const signingOut = this.signingOut;
    this.store.announce();
    return signingOut;
  }

  /** @param isHearsay - Whether another tab's news asked for it: what it finds is then not told back. */
  private load(isHearsay = false): Promise<void> {
    return this.latest.read((overtaken) => this.read(overtaken, isHearsay));
  }

  /** Applies who is signed in, unless overtaken: then the newer reading, if it is one, answers. */
  private async read(overtaken: AbortSignal, isHearsay: boolean): Promise<void> {
    await this.signingOut;
    let account: SessionAccount | null = null;
    try {
      if (!overtaken.aborted) account = await this.server.loadAccount(overtaken);
      // While open, a stale credential may be all that is wrong: renewing settles it.
      if (!account && this.store.snapshot.account && !overtaken.aborted) {
        if (await this.renewUnder(this.currentEpoch, isHearsay)) account = await this.server.loadAccount(overtaken);
      }
    } catch (error) {
      if (overtaken.aborted) return this.latest.answer;
      this.isStartUnannounced = false;
      throw GatewayCall.failureOf(error);
    }
    if (overtaken.aborted) return this.latest.answer;
    this.apply(account, isHearsay);
  }

  private apply(account: SessionAccount | null, isHearsay: boolean): void {
    const held = this.store.snapshot.account;
    // A start is told, and so is another person found here. Taken first: ending theirs forgets what was owed.
    const announces = this.isStartUnannounced || (!isHearsay && held !== null && held.id !== account?.id);
    this.isStartUnannounced = false;
    if (!account) {
      if (this.store.snapshot.state !== "ended") this.expire();
    } else if (this.open(account) && announces) {
      this.tabs.announce({ kind: "started" });
    }
  }

  /** @returns Whether the account is now the one open: a listener told of the previous one ending may step in. */
  private open(account: SessionAccount): boolean {
    const held = this.store.snapshot.account;
    if (held && held.id !== account.id && !this.closeForAnotherPerson()) return false;
    if (!this.store.snapshot.account) {
      if (this.controller.signal.aborted) this.controller = new AbortController();
      this.currentEpoch++;
    }
    this.server.gateway.openCredential?.(account.id);
    this.isEndUnannounced = false;
    this.hasBeenOpen = true;
    const state = this.renewal ? "renewing" : "open";
    this.store.publish({ state, account, ...NOT_OVER });
    return true;
  }

  private async askToRenew(session: AbortController, isHearsay: boolean): Promise<boolean> {
    let outcome: RenewalOutcome;
    try {
      outcome = await this.server.renew(session.signal, () => this.store.snapshot.account?.id ?? null);
    } catch (error) {
      // Signing out wins over a renewal in flight.
      if (session.signal.aborted) return false;
      this.settleRenewal();
      throw GatewayCall.failureOf(error) as ApiError;
    }
    if (session.signal.aborted) return false;
    if (outcome === "ended") this.expire();
    if (outcome === "replaced") this.replace(isHearsay);
    if (outcome !== "renewed") return false;
    this.currentEpoch++;
    this.settleRenewal();
    return true;
  }

  /**
   * The credential is now another person's: this tab's session ends and theirs is read. Nobody is told it ended, as
   * theirs is legitimately open; once it is open here the others are told it started, unless one of them led here,
   * since a tab that was never told of a sign-in at the provider would go on showing the previous person.
   */
  private replace(isHearsay: boolean): void {
    this.latest.supersede();
    if (!this.closeForAnotherPerson()) return;
    this.isStartUnannounced = !isHearsay;
    void this.load(isHearsay).catch(() => undefined);
  }

  private settleRenewal(): void {
    this.renewal = null;
    const { account } = this.store.snapshot;
    this.store.publish(account ? { state: "open", account, ...NOT_OVER } : { state: "checking", account, ...NOT_OVER });
  }

  /** The server says the session is over. A page that never had one has nothing to tell the other tabs. */
  private expire(): void {
    this.endHere(this.hasBeenOpen ? "expired" : "none", this.hasBeenOpen);
  }

  /** Ends the session in use; the listeners are told by the caller, once the other tabs have been. */
  private close(end: SessionEnd): void {
    this.renewal = null;
    this.isStartUnannounced = false;
    this.store.store({ state: "ended", account: null, ...end });
    this.controller.abort(ApiError.fromSessionEnd());
  }

  /** @returns Whether to go on with theirs: a listener told of this one ending may have signed out, for one. */
  private closeForAnotherPerson(): boolean {
    const { signal } = this.latest;
    this.close({ endReason: "expired", signOutState: "none" });
    this.store.announce();
    return !signal.aborted;
  }

  private announceEnd(reason: AnnouncedEndReason): void {
    this.tabs.announce({ kind: "ended", reason });
  }

  private async confirmSignOut(): Promise<void> {
    let signOutState: "confirmed" | "unconfirmed" = "confirmed";
    try {
      await this.server.signOut();
    } catch {
      signOutState = "unconfirmed";
    }
    this.signingOut = null;
    if (signOutState === "confirmed" && this.isEndUnannounced) this.announceEnd("signed_out");
    if (this.store.snapshot.signOutState !== "pending") return;
    this.store.publish({ state: "ended", account: null, endReason: "signed_out", signOutState });
  }

  /** What another tab says is followed, never announced back, so that tabs cannot echo each other. */
  private follow(change: SessionChange): void {
    if (change.kind === "ended") return this.endHere(change.reason, false);
    const comparison = this.server.gateway.compareCredential?.();
    // Read after comparing, on which the gateway may have signed out.
    const { account, signOutState } = this.store.snapshot;
    // Only an explicit `start` reopens a session the person signed out of here.
    if (signOutState !== "none") return;
    // The same cookie: nothing to read.
    if (account && comparison === "same") return;
    void this.load(true).catch(() => {
      // With nothing to compare, it cannot be told whose the next answer would be: better out than showing theirs.
      if (comparison === "unknown" && this.store.snapshot.account) this.endHere("expired", false);
    });
  }

  /** Ends the session without asking the server; `isNews` also tells the other tabs. */
  private endHere(reason: EndReason, isNews: boolean): void {
    this.latest.supersede();
    this.server.gateway.forgetCredential?.();
    if (this.store.snapshot.state === "ended") return;
    this.close({ endReason: reason, signOutState: "none" });
    if (isNews) this.announceEnd(reason as AnnouncedEndReason);
    this.store.announce();
  }
}
