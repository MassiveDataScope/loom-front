import type { SessionAccount, TokenSource } from "../core/index.js";
import { AbortRace } from "../core/abort-race.js";
import { GatewayCall } from "./gateway-call.js";
import type { RenewalOutcome, SessionGateway } from "./session-gateway.js";

/**
 * The product's calls, to its identity provider and its API. Make them with a `LoomClient` that has no `session`:
 * they must fail with an `ApiError`, or a 401 is read as a network failure.
 */
export interface TokenSessionCalls {
  /** A new access token from the provider; `null` or a 401 when the session is over. */
  readonly requestToken: (signal: AbortSignal) => Promise<string | null>;
  /**
   * Whose `token` it is; `null` or a 401 when nobody's. Send that token and no other: a new one is not the
   * gateway's `loadToken` until this has answered for it.
   */
  readonly loadAccount: (token: string, signal: AbortSignal) => Promise<SessionAccount | null>;
  /**
   * Ends the session at the provider. The gateway has already forgotten the token, so it is handed over here, for
   * this call alone; `null` when there was none.
   */
  readonly signOut: (token: string | null) => Promise<void>;
}

/** A new token and whose it is, not yet kept. */
interface Reading {
  readonly token: string;
  readonly account: SessionAccount;
}

/** One request for a new token and its account, shared by everyone who waits for it. */
interface TokenRequest {
  readonly controller: AbortController;
  waiters: number;
  outcome: Promise<Reading | null>;
}

/**
 * `SessionGateway` over a bearer token, which is also the `TokenSource` of the product's client. The token lives
 * only in a private field: it is never persisted, shown in an error or visible to JSON or enumeration.
 *
 * A new token is served by `loadToken` only once its account has been read and is the expected one, so a request
 * started during a renewal cannot go out as somebody else. One whose account could not be read is kept unserved and
 * tried again, so that the provider need not issue another.
 */
export class TokenSessionGateway implements SessionGateway, TokenSource {
  readonly #calls: TokenSessionCalls;
  #token: string | null = null;
  /** A token received whose account is not confirmed: nobody is given it. */
  #unconfirmed: string | null = null;
  /** A token the server has not confirmed it revoked: only a retry of `signOut` may use it. */
  #unrevoked: string | null = null;
  #pending: TokenRequest | undefined;

  constructor(calls: TokenSessionCalls) {
    this.#calls = calls;
  }

  loadToken(): Promise<string | null> {
    return Promise.resolve(this.#token);
  }

  async loadAccount(signal: AbortSignal): Promise<SessionAccount | null> {
    signal.throwIfAborted();
    const held = this.#token;
    if (held !== null) return this.#accountOf(held, signal);
    const reading = await this.#obtain(signal);
    return reading && this.#keep(reading.token) ? reading.account : null;
  }

  async renew(signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome> {
    signal.throwIfAborted();
    const reading = await this.#obtain(signal);
    if (reading && accountId !== null && reading.account.id !== accountId) {
      // Nothing of the previous account is kept; the new token waits, unserved, to be loaded as its own session.
      this.#token = null;
      return "replaced";
    }
    if (reading && this.#keep(reading.token)) return "renewed";
    this.#token = null;
    return "ended";
  }

  async signOut(): Promise<void> {
    // Never the unconfirmed one: it may be another person's.
    const token = this.#token ?? this.#unrevoked;
    this.forgetCredential();
    this.#unrevoked = token;
    try {
      await this.#calls.signOut(token);
    } catch (error) {
      throw GatewayCall.failureOf(error);
    }
    if (this.#unrevoked === token) this.#unrevoked = null;
  }

  forgetCredential(): void {
    this.#token = null;
    this.#unconfirmed = null;
    if (this.#pending) this.#abandon(this.#pending);
  }

  /** @returns Whether `token` is now the one served: not if it was dropped since it was read. */
  #keep(token: string): boolean {
    if (this.#unconfirmed === token) {
      this.#token = token;
      this.#unconfirmed = null;
      this.#unrevoked = null;
    }
    return this.#token === token;
  }

  #accountOf(token: string, signal: AbortSignal): Promise<SessionAccount | null> {
    return GatewayCall.orRefused(() => this.#calls.loadAccount(token, signal), null);
  }

  /** Waits for the request in flight, or starts one; the last waiter to leave abandons it. */
  async #obtain(signal: AbortSignal): Promise<Reading | null> {
    const request = this.#pending ?? this.#open();
    request.waiters++;
    try {
      return await new AbortRace(signal).against(request.outcome);
    } finally {
      if (--request.waiters === 0) this.#abandon(request);
    }
  }

  #open(): TokenRequest {
    const request: TokenRequest = { controller: new AbortController(), waiters: 0, outcome: Promise.resolve(null) };
    this.#pending = request;
    request.outcome = this.#receive(request);
    return request;
  }

  async #receive(request: TokenRequest): Promise<Reading | null> {
    const kept = this.#unconfirmed;
    let reading = await this.#read(request, kept ?? (await this.#issue(request)));
    // The one kept to try again may have expired meanwhile: ask for another, once.
    if (kept !== null && !reading && this.#pending === request) {
      this.#unconfirmed = null;
      reading = await this.#read(request, await this.#issue(request));
    }
    if (this.#pending !== request) return null;
    this.#pending = undefined;
    if (!reading) this.#unconfirmed = null;
    return reading;
  }

  async #read(request: TokenRequest, token: string | null): Promise<Reading | null> {
    if (token === null) return null;
    const account = await this.#accountOf(token, request.controller.signal);
    return account && { token, account };
  }

  /** A token that arrives for an abandoned request is dropped: the person may have signed out meanwhile. */
  async #issue(request: TokenRequest): Promise<string | null> {
    const token = await GatewayCall.orRefused(() => this.#calls.requestToken(request.controller.signal), null);
    if (this.#pending !== request) return null;
    this.#unconfirmed = token || null;
    return this.#unconfirmed;
  }

  #abandon(request: TokenRequest): void {
    request.controller.abort();
    if (this.#pending === request) this.#pending = undefined;
  }
}
