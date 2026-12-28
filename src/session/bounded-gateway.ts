import { ApiError, type SessionAccount } from "../core/index.js";
import { AbortRace } from "../core/abort-race.js";
import { Timer } from "../core/timer.js";
import type { RenewalOutcome, SessionGateway } from "./session-gateway.js";
import type { SessionTabs } from "./session-tabs.js";
import { TimeLimit } from "./time-limit.js";

/**
 * The session's calls to its gateway, each within a time limit that holds even when the gateway ignores its signal.
 * Those that may ask for a credential also take their turn among the tabs, and the limit covers the wait for it.
 */
export class BoundedGateway {
  private readonly limit: TimeLimit;

  constructor(
    readonly gateway: SessionGateway,
    private readonly tabs: SessionTabs,
    limitMs: number,
  ) {
    // Retryable: a gateway that does not answer in time says nothing about the session.
    this.limit = new TimeLimit(limitMs, Timer.schedule, () => ApiError.fromNetworkFailure(undefined));
  }

  /** @param cancel - Ends the wait early, with its reason. */
  loadAccount(cancel?: AbortSignal): Promise<SessionAccount | null> {
    const load = (signal: AbortSignal) => this.gateway.loadAccount(signal);
    return this.gateway.loadsWithoutTurn ? this.limit.run(load, cancel) : this.inTurn(load, cancel);
  }

  /** @param accountId - Read once the turn comes: who is open may have changed while waiting for it. */
  renew(cancel: AbortSignal, accountId: () => string | null): Promise<RenewalOutcome> {
    return this.inTurn((signal) => this.gateway.renew(signal, accountId()), cancel);
  }

  /** Without a turn: signing out never waits for another tab. */
  signOut(): Promise<void> {
    return this.limit.run(() => this.gateway.signOut());
  }

  private inTurn<T>(call: (signal: AbortSignal) => Promise<T>, cancel?: AbortSignal): Promise<T> {
    return this.limit.run(
      (signal) =>
        this.tabs.takeTurn(async () => {
          // The wait for the turn may have used up the time.
          signal.throwIfAborted();
          // Raced here too, so that a gateway which never settles does not keep the turn.
          return new AbortRace(signal).against(call(signal));
        }),
      cancel,
    );
  }
}
