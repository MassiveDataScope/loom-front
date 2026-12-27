import type { SessionAccount } from "../core/index.js";

/**
 * What a renewal found: the same person goes on (`renewed`), nobody does (`ended`), or the credential or cookie now
 * belongs to another account (`replaced`).
 */
export const RENEWAL_OUTCOMES = ["renewed", "ended", "replaced"] as const;
export type RenewalOutcome = (typeof RENEWAL_OUTCOMES)[number];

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
 * - `signOut` rejects when the server has not confirmed it.
 * - The product's own calls behind these must fail with an `ApiError` (use a `LoomClient` without `session`): any
 *   other error, a 401 included, is read as a network failure.
 */
export interface SessionGateway {
  loadAccount(signal: AbortSignal): Promise<SessionAccount | null>;
  renew(signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome>;
  signOut(): Promise<void>;
  /**
   * Drops whatever credential is held in memory, because the session ended without `signOut`. Local only: it
   * never reaches a server. A gateway that holds no credential leaves it out.
   */
  forgetCredential?(): void;
}
