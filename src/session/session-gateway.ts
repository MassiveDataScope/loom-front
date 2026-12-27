import type { SessionAccount } from "../core/index.js";

/**
 * What a renewal found: the same person goes on (`renewed`), nobody does (`ended`), or the credential or cookie now
 * belongs to another account (`replaced`).
 */
export const RENEWAL_OUTCOMES = ["renewed", "ended", "replaced"] as const;
export type RenewalOutcome = (typeof RENEWAL_OUTCOMES)[number];

/**
 * How the browser's credential now stands against the one opened here: the `same`, `missing` (signed out
 * elsewhere), an `other` session's, or `unknown` when there is nothing to compare.
 */
export type CredentialComparison = "same" | "missing" | "other" | "unknown";

/**
 * The server or identity provider a session talks to. Signing in is not here: it is the product's own form or the
 * provider's page, after which the product calls `session.start()`.
 *
 * Contract:
 * - `loadAccount` resolves who is signed in, or `null` when nobody is. It rejects when that cannot be known
 *   (network, 429, 5xx), never resolving `null` for it.
 * - `renew` says what became of the session of `accountId`, or takes any account as `renewed` when it is `null`
 *   (nobody is open yet); it rejects when it cannot be known. After `replaced`, nothing of the previous account may
 *   be used, and the credential of the new one is not handed out until `loadAccount` answers with it.
 * - Both reject, sending nothing, when their signal has already aborted.
 * - `signOut` rejects when the server has not confirmed it, and never ends the session of anyone but the one last
 *   opened with `openCredential`.
 * - The product's own calls behind these must fail with an `ApiError` (use a `LoomClient` without `session`): any
 *   other error, a 401 included, is read as a network failure.
 */
export interface SessionGateway {
  /** `loadAccount` changes no credential, so it need not wait for the other tabs' turn. */
  readonly loadsWithoutTurn?: boolean;
  loadAccount(signal: AbortSignal): Promise<SessionAccount | null>;
  renew(signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome>;
  signOut(): Promise<void>;
  /**
   * Drops whatever credential is held in memory, because the session ended without `signOut`. Local only: it
   * never reaches a server. A gateway that holds no credential leaves it out.
   */
  forgetCredential?(): void;
  /**
   * The session has opened this account, or goes on with it: from now on serve what was read with it. A read that
   * the session did not use changes nothing, so what is sent never gets ahead of who is on screen.
   */
  openCredential?(accountId: string): void;
  /**
   * For a credential the browser holds, which another tab can change unannounced. Local only: it asks no server.
   * Left out by a gateway whose credential is its own.
   */
  compareCredential?(): CredentialComparison;
}
