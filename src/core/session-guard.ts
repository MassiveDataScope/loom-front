/**
 * All `LoomClient` knows about a session (`Session` of the `session` layer is its implementation).
 *
 * Contract:
 * - `signal` belongs to the session in use. It aborts when that session ends, with an `ApiError`
 *   `session_ended` as its reason, and a later session has another signal.
 * - `epoch` grows each time the credential is replaced.
 */
export interface SessionGuard {
  /** Cancels what is left of this session. */
  readonly signal: AbortSignal;
  /** Identifies the credential in use without revealing it. */
  readonly epoch: number;
  /**
   * Renews at most once per `epoch`: a caller refused with an older one is answered `true` at once.
   *
   * @returns `false` when the session has ended.
   * @throws ApiError when it could not be known; the session stays as it was.
   */
  renew(refusedEpoch: number): Promise<boolean>;
  /**
   * The server refused the credential of `refusedEpoch` right after it was renewed: renewing does not help, so the
   * session ends. An epoch already replaced is ignored.
   */
  reportRenewedRefusal(refusedEpoch: number): void;
}
