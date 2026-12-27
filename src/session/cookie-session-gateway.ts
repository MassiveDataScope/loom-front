import { ApiError, type CsrfTokenSource, type SessionAccount } from "../core/index.js";
import { GatewayCall } from "./gateway-call.js";
import type { CredentialComparison, RenewalOutcome, SessionGateway } from "./session-gateway.js";

/**
 * The product's calls to its session service. Make them with a `LoomClient` that has no `session`: they must fail
 * with an `ApiError`, or a 401 is read as a network failure.
 */
export interface CookieSessionCalls {
  /** Who is signed in; `null` or a 401 when nobody is. */
  readonly loadAccount: (signal: AbortSignal) => Promise<SessionAccount | null>;
  /**
   * Ends the session at the server. Send `csrfToken` as the CSRF header and no other: it is the value of the session
   * being ended, which the server refuses (403) if the cookie has become another session's. `null` without a source.
   */
  readonly signOut: (csrfToken: string | null) => Promise<void>;
}

/** What one reading of the account found, not yet the session's. */
interface Reading {
  readonly accountId: string;
  readonly csrfToken: string | null;
}

/** How often the account is read again while the CSRF cookie keeps changing under the read. */
const MAX_ACCOUNT_READS = 3;

/**
 * `SessionGateway` over a session the server keeps in a cookie, the recommended mode: script never sees a
 * credential. There is nothing to renew, so `renew` asks again who is signed in, which also tells whether the
 * cookie is now another person's.
 *
 * Given the product's `CsrfTokenSource`, it is itself the `CsrfTokenSource` of the clients that have a `session`.
 * It serves the value of the account that is open, never the live cookie, and compares the two to tell, without
 * asking the server, that the cookie has become another session's: a client with `session` then sends nothing and
 * discards what arrives until the account has been read again.
 *
 * Without a source there is no such guard: until the tab finds out, requests go out, and are applied, as whoever
 * the cookie says, and signing out here may sign that person out.
 *
 * `signOutState` stays `unconfirmed` once the cookie is another session's: the server refuses to end this one from
 * here, and asking again cannot change it.
 */
export class CookieSessionGateway implements SessionGateway, CsrfTokenSource {
  /** Reading who is signed in rotates nothing. */
  readonly loadsWithoutTurn = true;
  readonly #calls: CookieSessionCalls;
  readonly #cookie: CsrfTokenSource | undefined;
  #reading: Reading | null = null;
  #csrfToken: string | null = null;
  /** The value of a session the server has not confirmed ended: only a retry of `signOut` uses it. */
  #unrevoked: string | null = null;
  #hasOpened = false;

  constructor(calls: CookieSessionCalls, csrf?: CsrfTokenSource) {
    this.#calls = calls;
    this.#cookie = csrf;
  }

  loadCsrfToken(): string | null {
    return this.#csrfToken;
  }

  async loadAccount(signal: AbortSignal): Promise<SessionAccount | null> {
    signal.throwIfAborted();
    return GatewayCall.orRefused(() => this.#read(signal), null);
  }

  async renew(signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome> {
    const account = await this.loadAccount(signal);
    if (account && (accountId === null || account.id === accountId)) {
      if (accountId !== null && !signal.aborted) this.openCredential(accountId);
      return "renewed";
    }
    this.#csrfToken = null;
    return account ? "replaced" : "ended";
  }

  openCredential(accountId: string): void {
    if (this.#reading?.accountId !== accountId) return;
    this.#csrfToken = this.#reading.csrfToken;
    this.#unrevoked = null;
    this.#hasOpened = true;
  }

  compareCredential(): CredentialComparison {
    if (!this.#hasOpened) return "unknown";
    try {
      const live = this.#liveValue();
      if (live !== this.#csrfToken) return live === null ? "missing" : "other";
      return live === null ? "unknown" : "same";
    } catch {
      return "missing";
    }
  }

  forgetCredential(): void {
    this.#reading = null;
    this.#csrfToken = null;
  }

  async signOut(): Promise<void> {
    try {
      // The live cookie only for a browser that never had a session opened here: after that it may be another's.
      const held = this.#csrfToken ?? this.#unrevoked;
      const csrfToken = held ?? (this.#hasOpened ? null : this.#liveValue());
      this.forgetCredential();
      this.#unrevoked = csrfToken;
      await this.#calls.signOut(csrfToken);
      this.#unrevoked = null;
    } catch (error) {
      throw GatewayCall.failureOf(error);
    }
  }

  /** What the script-readable cookie holds now; `null` without a source. */
  #liveValue(): string | null {
    return this.#cookie?.loadCsrfToken() ?? null;
  }

  /**
   * The account, with the CSRF value that was in force while it was read: a value that changed meanwhile may be
   * another person's. One that was missing and appeared is the server restoring it.
   */
  async #read(signal: AbortSignal): Promise<SessionAccount | null> {
    for (let attempt = 0; attempt < MAX_ACCOUNT_READS; attempt++) {
      const before = this.#liveValue();
      const account = await this.#calls.loadAccount(signal);
      const csrfToken = this.#liveValue();
      if (before !== null && before !== csrfToken) continue;
      if (account && !signal.aborted) this.#reading = { accountId: account.id, csrfToken };
      return account;
    }
    throw ApiError.fromNetworkFailure(undefined);
  }
}
