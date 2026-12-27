import type { SessionAccount } from "../core/index.js";
import { GatewayCall } from "./gateway-call.js";
import type { RenewalOutcome, SessionGateway } from "./session-gateway.js";

/**
 * The product's calls to its session service. Make them with a `LoomClient` that has no `session`: they must fail
 * with an `ApiError`, or a 401 is read as a network failure.
 */
export interface CookieSessionCalls {
  /** Who is signed in; `null` or a 401 when nobody is. */
  readonly loadAccount: (signal: AbortSignal) => Promise<SessionAccount | null>;
  readonly signOut: () => Promise<void>;
}

/**
 * `SessionGateway` over a session the server keeps in a cookie, the recommended mode: script never sees a
 * credential. There is nothing to renew, so `renew` asks again who is signed in, which also tells whether the
 * cookie is now another person's.
 */
export class CookieSessionGateway implements SessionGateway {
  readonly #calls: CookieSessionCalls;

  constructor(calls: CookieSessionCalls) {
    this.#calls = calls;
  }

  async loadAccount(signal: AbortSignal): Promise<SessionAccount | null> {
    signal.throwIfAborted();
    return GatewayCall.orRefused(() => this.#calls.loadAccount(signal), null);
  }

  async renew(signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome> {
    const account = await this.loadAccount(signal);
    if (!account) return "ended";
    return accountId !== null && account.id !== accountId ? "replaced" : "renewed";
  }

  async signOut(): Promise<void> {
    try {
      await this.#calls.signOut();
    } catch (error) {
      throw GatewayCall.failureOf(error);
    }
  }
}
