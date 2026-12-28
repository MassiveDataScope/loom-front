import { ApiError, type SessionAccount } from "../core/index.js";
import { AbortRace } from "../core/abort-race.js";
import { LinkedAbort } from "../core/linked-abort.js";
import type { RenewalOutcome, SessionGateway } from "./session-gateway.js";
import type { SessionTabs } from "./session-tabs.js";

/**
 * The session's calls to its gateway, each within a time limit that holds even when the gateway ignores its signal.
 * Those that may ask for a credential also take their turn among the tabs, and the limit covers the wait for it.
 */
export class BoundedGateway {
  constructor(
    readonly gateway: SessionGateway,
    private readonly tabs: SessionTabs,
    private readonly limitMs: number,
  ) {}

  /** @param cancel - Ends the wait early, with its reason. */
  loadAccount(cancel?: AbortSignal): Promise<SessionAccount | null> {
    const load = (signal: AbortSignal) => this.gateway.loadAccount(signal);
    return this.gateway.loadsWithoutTurn ? this.withinLimit(load, cancel) : this.inTurn(load, cancel);
  }

  /** @param accountId - Read once the turn comes: who is open may have changed while waiting for it. */
  renew(cancel: AbortSignal, accountId: () => string | null): Promise<RenewalOutcome> {
    return this.inTurn((signal) => this.gateway.renew(signal, accountId()), cancel);
  }

  /** Without a turn: signing out never waits for another tab. */
  signOut(): Promise<void> {
    return this.withinLimit(() => this.gateway.signOut());
  }

  private inTurn<T>(call: (signal: AbortSignal) => Promise<T>, cancel?: AbortSignal): Promise<T> {
    return this.withinLimit(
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

  /** @throws The signal's reason once it aborts: a retryable `ApiError` when the time is up. */
  private async withinLimit<T>(task: (signal: AbortSignal) => Promise<T>, cancel?: AbortSignal): Promise<T> {
    const timeUp = new AbortController();
    const timer = setTimeout(() => timeUp.abort(ApiError.fromNetworkFailure(undefined)), this.limitMs);
    const link = new LinkedAbort(cancel ? [cancel, timeUp.signal] : [timeUp.signal]);
    try {
      return await new AbortRace(link.signal).against(task(link.signal));
    } finally {
      link.release();
      clearTimeout(timer);
    }
  }
}
