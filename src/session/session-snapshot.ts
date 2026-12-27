import { Listeners } from "../core/listeners.js";
import type { SessionAccount } from "../core/index.js";

export const SESSION_STATES = ["checking", "open", "renewing", "ended"] as const;
export type SessionState = (typeof SESSION_STATES)[number];

/** Why a session ended: `none` when the page never had one. */
export const END_REASONS = ["none", "expired", "signed_out"] as const;
export type EndReason = (typeof END_REASONS)[number];

/** What the server has said about a sign-out asked from this tab: `none` when none was. */
export const SIGN_OUT_STATES = ["none", "pending", "confirmed", "unconfirmed"] as const;
export type SignOutState = (typeof SIGN_OUT_STATES)[number];

/** What the session is doing. Immutable: a change makes a new snapshot. */
export interface SessionSnapshot {
  readonly state: SessionState;
  /** Who is signed in; `null` unless a session is open or being renewed. */
  readonly account: SessionAccount | null;
  readonly endReason: EndReason;
  readonly signOutState: SignOutState;
}

/** The snapshot in force and those to be told when it changes. */
export class SnapshotStore {
  private current: SessionSnapshot = Object.freeze({
    state: "checking",
    account: null,
    endReason: "none",
    signOutState: "none",
  });
  private readonly listeners = new Listeners();

  get snapshot(): SessionSnapshot {
    return this.current;
  }

  subscribe(listener: () => void): () => void {
    return this.listeners.add(listener);
  }

  /** @returns Whether anything changed; nobody is told yet. */
  store(change: Partial<SessionSnapshot>): boolean {
    const next = { ...this.current, ...change };
    if (change.account) next.account = this.keptAccount(change.account);
    const keys = Object.keys(next) as (keyof SessionSnapshot)[];
    if (keys.every((key) => next[key] === this.current[key])) return false;
    this.current = Object.freeze(next);
    return true;
  }

  announce(): void {
    this.listeners.notify((listener) => {
      try {
        listener();
      } catch (error) {
        globalThis.reportError?.(error);
      }
    });
  }

  publish(change: Partial<SessionSnapshot>): void {
    if (this.store(change)) this.announce();
  }

  /**
   * The account as it is shown: only its three fields, frozen, so nothing else a product put in it is kept. The
   * same object as before while they say the same.
   */
  private keptAccount({ id, name, roles }: SessionAccount): SessionAccount {
    const held = this.current.account;
    const isSame =
      held?.id === id &&
      held.name === name &&
      held.roles.length === roles.length &&
      held.roles.every((role, index) => role === roles[index]);
    return isSame ? held : Object.freeze({ id, name, roles: Object.freeze([...roles]) });
  }
}
