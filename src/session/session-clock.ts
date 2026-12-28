/** How long a session has left, in seconds from the moment the server answered. */
export interface SessionTime {
  /** Until it closes for not being used. */
  readonly idleSeconds: number;
  /** Until it reaches its maximum length, however much it is used. */
  readonly maxSeconds: number;
}

/**
 * The server's count of the session's time, which is the only one that decides.
 *
 * Contract:
 * - `loadTime` resolves the time left and extends nothing.
 * - `extend` says the person is there: the idle time starts over, the maximum does not move.
 * - Both resolve `null` when there is no session any more, and reject when that cannot be known (network, 429,
 *   5xx), never resolving `null` for it.
 * - Both reject, sending nothing, when their signal has already aborted.
 */
export interface SessionClock {
  loadTime(signal: AbortSignal): Promise<SessionTime | null>;
  extend(signal: AbortSignal): Promise<SessionTime | null>;
}
