import { KeptSnapshot } from "../core/kept-snapshot.js";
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

/** Why a session is over and how its sign-out goes. `signed_out` with `none`: it was asked from another tab. */
export type SessionEnd =
  | { readonly endReason: "none" | "expired"; readonly signOutState: "none" }
  | { readonly endReason: "signed_out"; readonly signOutState: SignOutState };

interface NotOver {
  readonly endReason: "none";
  readonly signOutState: "none";
}

/**
 * What the session is doing. Immutable: a change makes a new snapshot. `account` is who is signed in: always there
 * while open, never once ended.
 */
export type SessionSnapshot =
  | ({ readonly state: "checking"; readonly account: null } & NotOver)
  | ({ readonly state: "open"; readonly account: SessionAccount } & NotOver)
  | ({ readonly state: "renewing"; readonly account: SessionAccount | null } & NotOver)
  | ({ readonly state: "ended"; readonly account: null } & SessionEnd);

/** What every session that is not over says of its end. */
export const NOT_OVER: NotOver = /* @__PURE__ */ Object.freeze({ endReason: "none", signOutState: "none" });

/** The snapshot in force and those to be told when it changes. */
export class SnapshotStore {
  private readonly kept = new KeptSnapshot<SessionSnapshot>({ state: "checking", account: null, ...NOT_OVER });
  private readonly listeners = new Listeners();

  get snapshot(): SessionSnapshot {
    return this.kept.value;
  }

  subscribe(listener: () => void): () => void {
    return this.listeners.add(listener);
  }

  /** @returns Whether anything changed; nobody is told yet. */
  store(next: SessionSnapshot): boolean {
    return this.kept.replace(next.account ? { ...next, account: this.keptAccount(next.account) } : next);
  }

  announce(): void {
    this.listeners.tell();
  }

  publish(next: SessionSnapshot): void {
    if (this.store(next)) this.announce();
  }

  /**
   * The account as it is shown: only its three fields, frozen, so nothing else a product put in it is kept. The
   * same object as before while they say the same.
   */
  private keptAccount({ id, name, roles }: SessionAccount): SessionAccount {
    const held = this.snapshot.account;
    const isSame =
      held?.id === id &&
      held.name === name &&
      held.roles.length === roles.length &&
      held.roles.every((role, index) => role === roles[index]);
    return isSame ? held : Object.freeze({ id, name, roles: Object.freeze([...roles]) });
  }
}
