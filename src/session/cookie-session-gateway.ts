import { ApiError, type CsrfTokenSource, type SessionAccount } from "../core/index.js";
import { callUnlessRefused, gatewayFailureOf } from "./gateway-call.js";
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
  readonly account: SessionAccount;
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
 * Signing out with a cookie that no longer matches reads the account first: the same person, in a new session or
 * with a lost CSRF cookie, is signed out with the value from that read. Another person never is, and `signOutState`
 * then stays `unconfirmed`, as the server cannot be asked to end this session from here.
 */
export class CookieSessionGateway implements SessionGateway, CsrfTokenSource {
  /** Reading who is signed in rotates nothing. */
  readonly loadsWithoutTurn = true;
  readonly #calls: CookieSessionCalls;
  readonly #cookie: CsrfTokenSource | undefined;
  #reading: Reading | null = null;
  #csrfToken: string | null = null;
  /** What `signOut` is ending until the server confirms it, for its retries; `undefined` when there is none. */
  #unrevoked: string | null | undefined;
  /** Whose session was last opened here. */
  #openedId: string | null = null;

  constructor(calls: CookieSessionCalls, csrf?: CsrfTokenSource) {
    this.#calls = calls;
    this.#cookie = csrf;
  }

  loadCsrfToken(): string | null {
    return this.#csrfToken;
  }

  async loadAccount(signal: AbortSignal): Promise<SessionAccount | null> {
    signal.throwIfAborted();
    const reading = await callUnlessRefused(() => this.#read(signal), null);
    if (reading && !signal.aborted) this.#reading = reading;
    return reading?.account ?? null;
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
    if (this.#reading?.account.id !== accountId) return;
    this.#csrfToken = this.#reading.csrfToken;
    this.#unrevoked = undefined;
    this.#openedId = accountId;
  }

  compareCredential(): CredentialComparison {
    if (this.#openedId === null) return "unknown";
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
      const held = this.#heldValue();
      this.forgetCredential();
      this.#unrevoked = held;
      await this.#calls.signOut(await this.#endingValue(held));
      this.#unrevoked = undefined;
    } catch (error) {
      throw gatewayFailureOf(error);
    }
  }

  /**
   * The value of the session being ended. The live cookie only on the first attempt where no session was ever
   * opened here: by a retry it may be another person's.
   */
  #heldValue(): string | null {
    if (this.#csrfToken !== null) return this.#csrfToken;
    if (this.#unrevoked !== undefined) return this.#unrevoked;
    return this.#openedId === null ? this.#liveValue() : null;
  }

  /**
   * The value to end the session with: another than the one held is sent only once a read has shown it to be the
   * same person's. The read may be slow, and another session open here meanwhile: it answers for itself only.
   *
   * @param held - The value of the session being ended.
   */
  async #endingValue(held: string | null): Promise<string | null> {
    const endedId = this.#openedId;
    if (endedId === null || this.#liveValue() === held) return held;
    const reading = await callUnlessRefused(() => this.#read(new AbortController().signal), null);
    return reading?.account.id === endedId ? reading.csrfToken : held;
  }

  /** What the script-readable cookie holds now; `null` without a source. */
  #liveValue(): string | null {
    return this.#cookie?.loadCsrfToken() ?? null;
  }

  /**
   * The account, with the CSRF value that was in force while it was read. A value that changed meanwhile, from or
   * to none included, may be another person's, so it is read again: a server restoring the cookie costs one read.
   */
  async #read(signal: AbortSignal): Promise<Reading | null> {
    for (let attempt = 0; attempt < MAX_ACCOUNT_READS; attempt++) {
      const before = this.#liveValue();
      const account = await this.#calls.loadAccount(signal);
      const csrfToken = this.#liveValue();
      if (before === csrfToken) return account && { account, csrfToken };
    }
    throw ApiError.fromNetworkFailure(undefined);
  }
}
